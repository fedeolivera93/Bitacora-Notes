import React from 'react';
import { BitacoraState, pad, SlotType, PageItem } from '../types';
import { TaskRow } from './TaskRow';
import { PageCard } from './PageCard';

interface SearchViewProps {
  state: BitacoraState;
  query: string;
  onToggleTask: (id: string) => void;
  onFocusTask: (id: string) => void;
  onMoveSlot: (id: string) => void;
  onUpdateTask: (id: string, text: string, note: string, slot: SlotType, urgent: boolean) => void;
  onDeleteTask: (id: string) => void;
  onOpenPage?: (page: PageItem) => void;
  onDeletePage?: (id: string) => void;
}

export const SearchView: React.FC<SearchViewProps> = ({
  state,
  query,
  onToggleTask,
  onFocusTask,
  onMoveSlot,
  onUpdateTask,
  onDeleteTask,
  onOpenPage,
  onDeletePage,
}) => {
  const q = query.trim().toLowerCase();
  const ts = state.tasks.filter((t) =>
    ((t.text || '') + ' ' + (t.note || '')).toLowerCase().includes(q)
  );
  const openTasks = ts.filter((t) => !t.done);
  const doneTasks = ts.filter((t) => t.done);

  // Filter pages matching title or content
  const pages = (state.pages || []).filter((p) =>
    ((p.title || '') + ' ' + (p.content || '')).toLowerCase().includes(q)
  );

  let sectionIdx = 0;

  if (!ts.length && !pages.length) {
    return (
      <div className="blank">
        <p>Nada que encaje con «{query}».</p>
      </div>
    );
  }

  return (
    <div>
      {openTasks.length > 0 && (
        <section className="grp">
          <h3 className="grp-h">
            <span className="gi">{pad(++sectionIdx)}</span>
            PENDIENTES
          </h3>
          <ul className="tlist">
            {openTasks.map((t) => {
              const ctx = t.ctx ? state.ctx.find((c) => c.id === t.ctx) : undefined;
              return (
                <TaskRow
                  key={t.id}
                  task={t}
                  context={ctx}
                  isFocused={state.focus === t.id}
                  showCtxTag={!!ctx}
                  showSlotTag
                  onToggle={onToggleTask}
                  onFocus={onFocusTask}
                  onMoveSlot={onMoveSlot}
                  onUpdate={onUpdateTask}
                  onDelete={onDeleteTask}
                  onDragStart={() => {}}
                  onDragEnd={() => {}}
                  onDragOverTask={() => {}}
                  onDropOnTask={() => {}}
                />
              );
            })}
          </ul>
        </section>
      )}

      {doneTasks.length > 0 && (
        <section className="grp">
          <h3 className="grp-h">
            <span className="gi">{pad(++sectionIdx)}</span>
            COMPLETADAS
          </h3>
          <ul className="tlist">
            {doneTasks.map((t) => {
              const ctx = t.ctx ? state.ctx.find((c) => c.id === t.ctx) : undefined;
              return (
                <TaskRow
                  key={t.id}
                  task={t}
                  context={ctx}
                  isFocused={state.focus === t.id}
                  showCtxTag
                  showSlotTag
                  onToggle={onToggleTask}
                  onFocus={onFocusTask}
                  onMoveSlot={onMoveSlot}
                  onUpdate={onUpdateTask}
                  onDelete={onDeleteTask}
                  onDragStart={() => {}}
                  onDragEnd={() => {}}
                  onDragOverTask={() => {}}
                  onDropOnTask={() => {}}
                />
              );
            })}
          </ul>
        </section>
      )}

      {pages.length > 0 && (
        <section className="grp">
          <h3 className="grp-h">
            <span className="gi">{pad(++sectionIdx)}</span>
            PÁGINAS Y DOCUMENTOS
            <span className="gc">{pages.length}</span>
          </h3>
          <div className="page-cards-grid">
            {pages.map((p) => {
              const ctx = state.ctx.find((c) => c.id === p.ctx);
              const group = p.groupId ? ctx?.groups.find((g) => g.id === p.groupId) : undefined;
              const locationLabel = ctx
                ? `${ctx.name}${group ? ` / ${group.name}` : ''}`
                : undefined;

              return (
                <PageCard
                  key={p.id}
                  page={p}
                  groupName={locationLabel}
                  onOpen={(pageToOpen) => onOpenPage && onOpenPage(pageToOpen)}
                  onDelete={(id) => onDeletePage && onDeletePage(id)}
                />
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
};
