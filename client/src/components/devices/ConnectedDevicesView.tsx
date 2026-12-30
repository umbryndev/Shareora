import React, { useEffect, useMemo, useState } from 'react';
import { Laptop, Smartphone, Tablet, Monitor, Search, LayoutGrid, List, Link2, ChevronDown, ArrowUpDown, Radio, X } from 'lucide-react';
import { DeviceInfo } from '../../types';
import './ConnectedDevicesView.css';
import { CustomSelect } from '../common/CustomSelect';

interface ConnectedDevicesViewProps {
  currentDevice: DeviceInfo;
  connectedDevices: DeviceInfo[];
  onDisconnectPeer: (peerId: string) => void;
  onOpenJoinModal?: () => void;
}

type DeviceFilter = 'all' | 'local' | 'remote';
type DeviceIcon = typeof Laptop;

function deviceIcon(os: string): DeviceIcon {
  const name = os.toLowerCase();
  if (name.includes('ipad') || name.includes('tablet')) return Tablet;
  if (name.includes('android') || name.includes('ios') || name.includes('iphone')) return Smartphone;
  if (name.includes('windows') || name.includes('mac') || name.includes('linux')) return Laptop;
  return Monitor;
}

function connectionAge(time: number, now: number) {
  if (!Number.isFinite(time) || time <= 0 || time > now) return 'Time unavailable';
  const minutes = Math.floor((now - time) / 60000);
  if (minutes < 1) return 'Connected just now';
  if (minutes < 60) return `Connected ${minutes}m ago`;
  return `Connected ${Math.floor(minutes / 60)}h ago`;
}

export const ConnectedDevicesView: React.FC<ConnectedDevicesViewProps> = ({
  currentDevice, connectedDevices, onDisconnectPeer, onOpenJoinModal,
}) => {
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<DeviceFilter>('all');
  const [sort, setSort] = useState<'name' | 'recent'>('name');
  const [layout, setLayout] = useState<'grid' | 'list'>('grid');
  const [expanded, setExpanded] = useState<string | null>(null);
  const [now, setNow] = useState(Date.now);

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 60000);
    return () => window.clearInterval(timer);
  }, []);

  const devices = useMemo(() => {
    const all = [{ device: currentDevice, local: true }, ...connectedDevices
      .filter(device => device.peerId !== currentDevice.peerId)
      .map(device => ({ device, local: false }))];
    const term = query.trim().toLowerCase();
    return all.filter(({ device, local }) =>
      (filter === 'all' || (filter === 'local' ? local : !local)) &&
      (!term || [device.deviceName, device.os, device.browser, device.peerId].some(value => value.toLowerCase().includes(term)))
    ).sort((a, b) => {
      if (a.local !== b.local) return a.local ? -1 : 1;
      return sort === 'recent' ? b.device.connectedAt - a.device.connectedAt :
        a.device.deviceName.localeCompare(b.device.deviceName);
    });
  }, [currentDevice, connectedDevices, query, filter, sort]);

  return <div className="devices-page">
    <div className="devices-heading">
      <div>
        <div className="page-kicker"><span className="kicker-line" /> Workspace</div>
        <h1>Connected devices</h1>
        <p>View this device and the devices connected to your session.</p>
      </div>
      {onOpenJoinModal && <button className="primary-action" onClick={onOpenJoinModal}><Link2 size={17} /> Pair device</button>}
    </div>

    <div className="devices-summary">
      <div className="summary-symbol"><Radio size={21} /></div>
      <div><strong>Device activity</strong><p>Current session presence</p></div>
      <div className="summary-count"><span className="presence-dot" /> {connectedDevices.filter(d => d.peerId !== currentDevice.peerId).length} connected peers</div>
    </div>

    <section aria-label="Device directory">
      <div className="device-toolbar">
        <div className="device-filters" role="group" aria-label="Filter devices">
          {(['all', 'local', 'remote'] as const).map(value => <button key={value}
            aria-pressed={filter === value} onClick={() => setFilter(value)}>
            {value === 'all' ? 'All devices' : value === 'local' ? 'This device' : 'Peers'}
          </button>)}
        </div>
        <div className="device-tools">
          <div className="device-search"><Search size={16} />
            <input aria-label="Search devices" placeholder="Search devices" value={query} onChange={e => setQuery(e.target.value)} />
            {query && <button aria-label="Clear device search" onClick={() => setQuery('')}><X size={15} /></button>}
          </div>
          <div className="device-sort-control">
            <ArrowUpDown size={15} />
            <CustomSelect aria-label="Sort devices" value={sort}
              options={[{ value: 'name', label: 'Name' }, { value: 'recent', label: 'Recent' }]}
              onChange={value => setSort(value as 'name' | 'recent')} />
          </div>
          <div className="device-layout" role="group" aria-label="Device layout">
            <button aria-label="Grid view" aria-pressed={layout === 'grid'} onClick={() => setLayout('grid')}><LayoutGrid size={16} /></button>
            <button aria-label="List view" aria-pressed={layout === 'list'} onClick={() => setLayout('list')}><List size={16} /></button>
          </div>
        </div>
      </div>
      {devices.length ? <div className={`device-directory ${layout}`}>
        {devices.map(({ device, local }) => {
          const Icon = deviceIcon(device.os);
          const open = expanded === device.peerId;
          return <article className="directory-card" key={device.peerId}>
            <div className="directory-profile">
              <div className="directory-icon"><Icon size={24} strokeWidth={1.6} /></div>
              <div className="directory-name"><h2>{device.deviceName}</h2><p>{device.os} · {device.browser}</p></div>
              <span className="directory-badge"><span className="presence-dot" /> {local ? 'This device' : 'Connected'}</span>
            </div>
            <div className="directory-meta">
              <span>{device.isHost ? 'Host' : 'Guest'}</span>
              <span>{local ? 'Current device' : connectionAge(device.connectedAt, now)}</span>
              {!local && typeof device.ping === 'number' && <span>{device.ping} ms</span>}
            </div>
            <div className="directory-actions">
              <button className="details-button" aria-expanded={open} onClick={() => setExpanded(open ? null : device.peerId)}>
                Details <ChevronDown size={15} className={open ? 'rotated' : ''} />
              </button>
              {!local && <button className="disconnect-button" onClick={() => onDisconnectPeer(device.peerId)}>Disconnect</button>}
            </div>
            {open && <dl className="directory-details"><dt>Peer identifier</dt><dd>{device.peerId}</dd></dl>}
          </article>;
        })}
      </div> : (filter === 'remote' && !query && connectedDevices.length === 0) ? null : <div className="directory-empty">
        <Monitor size={24} /><strong>No matching devices</strong>
        <p>Change the filter or search to see more devices.</p>
        <button className="secondary-action" onClick={() => { setQuery(''); setFilter('all'); }}>Clear filters</button>
      </div>}
      {connectedDevices.length === 0 && filter !== 'local' && !query && <div className="directory-empty peer-empty">
        <Radio size={24} /><strong>No other devices connected</strong>
        <p>Devices will appear here when they join your session.</p>
        {onOpenJoinModal && <button className="secondary-action" onClick={onOpenJoinModal}><Link2 size={15} /> Pair device</button>}
      </div>}
    </section>
  </div>;
};


