import { useEffect, useRef, useState } from 'react'
import {
  useStore, setUi, switchWorkspace, createWorkspace, updateWorkspace, deleteWorkspace, workspaceTabCount, WORKSPACE_COLORS
} from '../store'
import { Icon } from '../icons'

/** The workspace chip at the start of the tab strip (or the top of the vertical tab sidebar). */
export function WorkspaceSwitcher({ vertical = false }: { vertical?: boolean }): React.JSX.Element | null {
  const workspaces = useStore((s) => s.workspaces)
  const wsId = useStore((s) => s.wsId)
  const open = useStore((s) => s.ui.workspaces)
  const incognito = useStore((s) => s.init.incognito)
  if (incognito) return null
  const current = workspaces.find((w) => w.id === wsId) ?? workspaces[0]
  return (
    <div className={`ws-switcher ${vertical ? 'vertical' : ''}`}>
      <button
        className={`ws-chip ${open ? 'toggled' : ''}`}
        title={`Workspace: ${current?.name} — click to switch`}
        onClick={() => setUi({ workspaces: !open, menu: false, downloads: false, siteInfo: false, shields: false })}
      >
        <span className="ws-dot" style={{ background: current?.color }} />
        <span className="ws-name">{current?.name}</span>
        <Icon name="down" size={14} />
      </button>
      {open && <WorkspacePanel />}
    </div>
  )
}

const tabCount = (n: number): string => `${n} tab${n === 1 ? '' : 's'}`

function WorkspacePanel(): React.JSX.Element {
  const workspaces = useStore((s) => s.workspaces)
  const wsId = useStore((s) => s.wsId)
  useStore((s) => s.tabs.length + Object.keys(s.parked).length) // re-render tab counts
  const [editing, setEditing] = useState<string | null>(null)

  const remove = (id: string, name: string): void => {
    const n = workspaceTabCount(id)
    if (n > 0 && !window.confirm(`Delete “${name}” and close its ${n} tab${n === 1 ? '' : 's'}?`)) return
    deleteWorkspace(id)
  }

  return (
    <div className="popover ws-panel" onMouseDown={(e) => e.stopPropagation()}>
      <div className="pop-title"><span>Workspaces</span></div>
      <div className="ws-list">
        {workspaces.map((w) =>
          editing === w.id ? (
            <WorkspaceEditor key={w.id} id={w.id} name={w.name} color={w.color} onDone={() => setEditing(null)} />
          ) : (
            <div key={w.id} className={`ws-row ${w.id === wsId ? 'current' : ''}`} onClick={() => switchWorkspace(w.id)}>
              <span className="ws-dot" style={{ background: w.color }} />
              <span className="ws-row-name">{w.name}</span>
              <span className="ws-count">{tabCount(workspaceTabCount(w.id))}</span>
              <button className="ws-act" title="Rename" onClick={(e) => { e.stopPropagation(); setEditing(w.id) }}>
                <Icon name="edit" size={15} />
              </button>
              {workspaces.length > 1 && (
                <button className="ws-act" title="Delete workspace" onClick={(e) => { e.stopPropagation(); remove(w.id, w.name) }}>
                  <Icon name="trash" size={15} />
                </button>
              )}
              {w.id === wsId && <Icon name="check" size={16} className="ws-check" />}
            </div>
          )
        )}
      </div>
      <button
        className="menu-item"
        onClick={() => {
          setEditing(createWorkspace(undefined, true, true))
        }}
      >
        <Icon name="add" size={18} />
        <span>New workspace</span>
      </button>
      <p className="ws-hint">Each workspace keeps its own tabs. Tabs in the others sleep until you switch back.</p>
    </div>
  )
}

function WorkspaceEditor({ id, name, color, onDone }: { id: string; name: string; color: string; onDone: () => void }): React.JSX.Element {
  const [value, setValue] = useState(name)
  const input = useRef<HTMLInputElement>(null)
  useEffect(() => input.current?.select(), [])
  const save = (): void => {
    updateWorkspace(id, { name: value })
    onDone()
  }
  return (
    <div className="ws-edit">
      <input
        ref={input}
        className="text-input"
        value={value}
        maxLength={40}
        onChange={(e) => setValue(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') save()
          if (e.key === 'Escape') { e.stopPropagation(); onDone() }
        }}
      />
      <div className="ws-colors">
        {WORKSPACE_COLORS.map((c) => (
          <button key={c} className={`ws-color ${c === color ? 'on' : ''}`} style={{ background: c }} title="Color" onClick={() => updateWorkspace(id, { color: c })}>
            {c === color && <Icon name="check" size={12} />}
          </button>
        ))}
      </div>
      <button className="btn primary" onClick={save}>Done</button>
    </div>
  )
}
