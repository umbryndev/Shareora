import { VirtualFileNode } from '../types';

// Map of relative paths to native FileSystemHandle or File object
export class HostFileSystemStore {
  private static instance: HostFileSystemStore;
  private directoryHandle: any = null;
  private fileMap = new Map<string, File | any>(); // path -> File or FileSystemFileHandle
  private rootDirectoryName = '';

  private constructor() {}

  public static getInstance(): HostFileSystemStore {
    if (!HostFileSystemStore.instance) {
      HostFileSystemStore.instance = new HostFileSystemStore();
    }
    return HostFileSystemStore.instance;
  }

  public setDirectoryHandle(handle: any, rootName: string) {
    this.directoryHandle = handle;
    this.rootDirectoryName = rootName;
    this.fileMap.clear();
  }

  public registerFile(path: string, fileOrHandle: File | any) {
    this.fileMap.set(path, fileOrHandle);
  }

  public async getFile(path: string): Promise<File | null> {
    const item = this.fileMap.get(path);
    if (!item) return null;

    if (item instanceof File) {
      return item;
    }

    // It's a FileSystemFileHandle
    if (item.getFile) {
      return await item.getFile();
    }

    return null;
  }

  private isValidSegment(segment: string): boolean {
    if (!segment || segment === '.' || segment === '..') return false;
    if (segment.includes('/') || segment.includes('\\') || segment.includes('\0')) return false;
    if (/[\x00-\x1f]/.test(segment)) return false;
    return true;
  }

  private sanitizeRelativeSegments(relPath: string): string[] | null {
    if (!relPath || relPath === '.') return [];
    const parts = relPath.split('/').filter(Boolean);
    for (const part of parts) {
      if (!this.isValidSegment(part)) return null;
    }
    return parts;
  }

  public async writeFile(
    subPath: string,
    fileName: string,
    data: Blob | ArrayBuffer,
    allowOverwrite = true
  ): Promise<boolean> {
    if (!this.directoryHandle) {
      console.warn('Native Directory Handle not available for writing back.');
      return false;
    }

    if (!this.isValidSegment(fileName)) {
      console.warn('[Security] Rejected invalid fileName for writeFile:', fileName);
      return false;
    }

    const parts = this.sanitizeRelativeSegments(subPath);
    if (parts === null) {
      console.warn('[Security] Rejected invalid subPath for writeFile:', subPath);
      return false;
    }

    try {
      let targetDir = this.directoryHandle;
      for (const part of parts) {
        targetDir = await targetDir.getDirectoryHandle(part, { create: true });
      }

      if (!allowOverwrite) {
        try {
          await targetDir.getFileHandle(fileName, { create: false });
          console.warn('[Security] Blocked overwrite because allowOverwrite is false:', fileName);
          return false;
        } catch {
          // File does not exist yet, safe to create
        }
      }

      const fileHandle = await targetDir.getFileHandle(fileName, { create: true });
      const writable = await fileHandle.createWritable();
      await writable.write(data);
      await writable.close();
      return true;
    } catch (err) {
      console.error('Error writing file back to local disk:', err);
      return false;
    }
  }

  public async deleteFile(path: string): Promise<boolean> {
    if (!this.directoryHandle) return false;
    const parts = this.sanitizeRelativeSegments(path);
    if (!parts || parts.length === 0) {
      console.warn('[Security] Rejected invalid path for deleteFile:', path);
      return false;
    }

    try {
      const fileName = parts.pop()!;
      let targetDir = this.directoryHandle;
      for (const part of parts) {
        targetDir = await targetDir.getDirectoryHandle(part, { create: false });
      }

      await targetDir.removeEntry(fileName);
      this.fileMap.delete(path);
      return true;
    } catch (err) {
      console.error('Error deleting local file:', err);
      return false;
    }
  }

  public getRootName(): string {
    return this.rootDirectoryName;
  }

  public clear() {
    this.directoryHandle = null;
    this.fileMap.clear();
    this.rootDirectoryName = '';
  }
}

// Traverse window.showDirectoryPicker() recursively without reading whole files into memory
export async function scanFileSystemAccessDirectory(
  dirHandle: any,
  parentPath = ''
): Promise<{ rootNode: VirtualFileNode; totalSize: number; totalFiles: number }> {
  const store = HostFileSystemStore.getInstance();
  let totalSize = 0;
  let totalFiles = 0;

  async function traverse(currentDir: any, currentPath: string): Promise<VirtualFileNode> {
    const node: VirtualFileNode = {
      id: 'node_' + Math.random().toString(36).substring(2, 9),
      name: currentDir.name,
      path: currentPath,
      size: 0,
      type: 'directory',
      lastModified: Date.now(),
      isDirectory: true,
      children: [],
    };

    // Iterate through directory entries asynchronously
    for await (const [name, entry] of currentDir.entries()) {
      const entryPath = currentPath ? `${currentPath}/${name}` : name;
      if (entry.kind === 'directory') {
        const subDirNode = await traverse(entry, entryPath);
        node.children?.push(subDirNode);
        node.size += subDirNode.size;
      } else if (entry.kind === 'file') {
        try {
          const file = await entry.getFile();
          store.registerFile(entryPath, entry); // store handle
          const fileNode: VirtualFileNode = {
            id: 'file_' + Math.random().toString(36).substring(2, 9),
            name: entry.name,
            path: entryPath,
            size: file.size,
            type: file.type || getMimeTypeFromExt(entry.name),
            lastModified: file.lastModified,
            isDirectory: false,
          };
          node.children?.push(fileNode);
          node.size += file.size;
          totalSize += file.size;
          totalFiles++;
        } catch (e) {
          console.warn(`Could not read metadata for ${entry.name}`, e);
        }
      }
    }

    // Sort children: directories first, then alphabetical
    node.children?.sort((a, b) => {
      if (a.isDirectory === b.isDirectory) return a.name.localeCompare(b.name);
      return a.isDirectory ? -1 : 1;
    });

    return node;
  }

  store.setDirectoryHandle(dirHandle, dirHandle.name);
  const rootNode = await traverse(dirHandle, '');
  return { rootNode, totalSize, totalFiles };
}

// Fallback directory traversal for standard <input type="file" webkitdirectory>
export function scanWebkitFileList(
  fileList: FileList
): { rootNode: VirtualFileNode; totalSize: number; totalFiles: number; rootName: string } {
  const store = HostFileSystemStore.getInstance();
  let totalSize = 0;
  let totalFiles = fileList.length;

  if (fileList.length === 0) {
    const emptyNode: VirtualFileNode = {
      id: 'empty_root',
      name: 'Empty Folder',
      path: '',
      size: 0,
      type: 'directory',
      lastModified: Date.now(),
      isDirectory: true,
      children: [],
    };
    return { rootNode: emptyNode, totalSize: 0, totalFiles: 0, rootName: 'Shared Folder' };
  }

  // Derive root folder name from first file's webkitRelativePath
  const firstPath = fileList[0].webkitRelativePath || fileList[0].name;
  const rootName = firstPath.split('/')[0] || 'Shared Folder';
  store.clear();

  const rootNode: VirtualFileNode = {
    id: 'root_node',
    name: rootName,
    path: '',
    size: 0,
    type: 'directory',
    lastModified: Date.now(),
    isDirectory: true,
    children: [],
  };

  for (let i = 0; i < fileList.length; i++) {
    const file = fileList[i];
    totalSize += file.size;

    const fullRelPath = file.webkitRelativePath || file.name;
    // Strip root folder prefix if present so paths are relative to shared folder
    const pathSegments = fullRelPath.split('/');
    if (pathSegments.length > 1 && pathSegments[0] === rootName) {
      pathSegments.shift();
    }
    const relativePath = pathSegments.join('/');

    store.registerFile(relativePath, file);

    // Build hierarchy
    let currentDir = rootNode;
    let accumulatedPath = '';

    for (let s = 0; s < pathSegments.length - 1; s++) {
      const seg = pathSegments[s];
      accumulatedPath = accumulatedPath ? `${accumulatedPath}/${seg}` : seg;
      let existingChild = currentDir.children?.find((c) => c.isDirectory && c.name === seg);
      if (!existingChild) {
        existingChild = {
          id: 'dir_' + Math.random().toString(36).substring(2, 9),
          name: seg,
          path: accumulatedPath,
          size: 0,
          type: 'directory',
          lastModified: Date.now(),
          isDirectory: true,
          children: [],
        };
        currentDir.children?.push(existingChild);
      }
      existingChild.size += file.size;
      currentDir = existingChild;
    }

    const fileName = pathSegments[pathSegments.length - 1];
    currentDir.children?.push({
      id: 'file_' + Math.random().toString(36).substring(2, 9),
      name: fileName,
      path: relativePath,
      size: file.size,
      type: file.type || getMimeTypeFromExt(fileName),
      lastModified: file.lastModified,
      isDirectory: false,
    });
    rootNode.size += file.size;
  }

  // Sort recursively
  function sortNode(n: VirtualFileNode) {
    if (n.children) {
      n.children.sort((a, b) => {
        if (a.isDirectory === b.isDirectory) return a.name.localeCompare(b.name);
        return a.isDirectory ? -1 : 1;
      });
      n.children.forEach(sortNode);
    }
  }
  sortNode(rootNode);

  return { rootNode, totalSize, totalFiles, rootName };
}

export function getMimeTypeFromExt(filename: string): string {
  const ext = filename.split('.').pop()?.toLowerCase();
  switch (ext) {
    case 'pdf': return 'application/pdf';
    case 'png': return 'image/png';
    case 'jpg':
    case 'jpeg': return 'image/jpeg';
    case 'gif': return 'image/gif';
    case 'svg': return 'image/svg+xml';
    case 'webp': return 'image/webp';
    case 'mp4': return 'video/mp4';
    case 'webm': return 'video/webm';
    case 'mov': return 'video/quicktime';
    case 'mp3': return 'audio/mpeg';
    case 'wav': return 'audio/wav';
    case 'ogg': return 'audio/ogg';
    case 'txt': return 'text/plain';
    case 'csv': return 'text/csv';
    case 'json': return 'application/json';
    case 'js':
    case 'ts': return 'text/javascript';
    case 'html': return 'text/html';
    case 'css': return 'text/css';
    case 'zip': return 'application/zip';
    case 'tar': return 'application/x-tar';
    case 'gz': return 'application/gzip';
    default: return 'application/octet-stream';
  }
}
