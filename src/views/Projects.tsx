import { useState } from 'react'
import { ArrowRight, CheckCircle2, FolderKanban, Plus } from 'lucide-react'
import type { Project, Task } from '@/types'
import { useAppStore } from '@/store/AppStore'
import { active, minutesLabel, prettyDate, taskMinutes } from '@/lib/utils'
import { CategoryBadge, EmptyState, ProgressRing } from '@/components/Common'
import { TaskRow } from '@/components/TaskRow'

export function Projects({ onEditProject, onNewProject, onEditTask, onNewTask }: { onEditProject: (project: Project) => void; onNewProject: () => void; onEditTask: (task: Task) => void; onNewTask: (projectId: string) => void }) {
  const { state, startTimer } = useAppStore()
  const [status, setStatus] = useState<'active' | 'someday' | 'completed'>('active')
  const [selectedId, setSelectedId] = useState<string>()
  const projects = active(state.projects).filter(project => project.status === status)
  const selected = projects.find(project => project.id === selectedId) ?? projects[0]
  const projectTasks = selected ? active(state.tasks).filter(task => task.projectId === selected.id) : []
  const openTasks = projectTasks.filter(task => !task.completedAt)
  const doneTasks = projectTasks.filter(task => task.completedAt)
  const allSubs = projectTasks.flatMap(task => task.subtasks)
  const progress = allSubs.length ? allSubs.filter(sub => sub.done).length / allSubs.length : projectTasks.length ? doneTasks.length / projectTasks.length : 0
  const invested = selected ? taskMinutes(state, selected.id) + state.sessions.filter(session => !session.deletedAt && session.taskId && projectTasks.some(task => task.id === session.taskId)).reduce((sum, session) => sum + session.minutes, 0) : 0
  return <div className="page projects-page">
    <header className="view-header"><div><p className="eyebrow">Outcomes, not just checkboxes</p><h1>Projects</h1><p>Keep the finish line fixed and make the next action obvious.</p></div><button className="button primary" onClick={onNewProject}><Plus size={17} />New project</button></header>
    <div className="filter-row">{(['active','someday','completed'] as const).map(item => <button key={item} className={status === item ? 'active' : ''} onClick={() => { setStatus(item); setSelectedId(undefined) }}>{item === 'someday' ? 'Someday' : item[0].toUpperCase() + item.slice(1)}</button>)}</div>
    {projects.length ? <div className="projects-layout"><div className="project-cards">{projects.map(project => {
      const tasks = active(state.tasks).filter(task => task.projectId === project.id)
      const remaining = tasks.filter(task => !task.completedAt).reduce((sum, task) => sum + task.remaining, 0)
      return <button key={project.id} className={`project-card ${selected?.id === project.id ? 'selected' : ''}`} onClick={() => setSelectedId(project.id)} style={{ '--project': project.color } as React.CSSProperties}><div className="project-card-top"><span className="project-symbol"><FolderKanban size={20} /></span><CategoryBadge category={project.category} /></div><h2>{project.title}</h2><p>{project.description}</p><div className="project-card-meta"><span>{tasks.filter(t => !t.completedAt).length} open tasks</span><span>{minutesLabel(remaining)} left</span></div>{project.deadline && <div className="project-deadline">Due {prettyDate(project.deadline, 'MMM d')}</div>}<ArrowRight className="project-arrow" size={18} /></button>
    })}</div>{selected && <section className="panel project-detail"><header className="project-detail-header" style={{ '--project': selected.color } as React.CSSProperties}><div><CategoryBadge category={selected.category} /><h2>{selected.title}</h2><p>{selected.description}</p></div><ProgressRing value={progress} size={72} color={selected.color}><strong>{Math.round(progress * 100)}%</strong></ProgressRing></header><div className="project-stats"><div><span>Open work</span><strong>{openTasks.length} tasks</strong></div><div><span>Time invested</span><strong>{minutesLabel(invested)}</strong></div><div><span>Target</span><strong>{selected.targetHours} hours</strong></div></div><div className="project-actions"><button className="button primary small" onClick={() => onNewTask(selected.id)}><Plus size={15} />Add task</button><button className="button secondary small" onClick={() => onEditProject(selected)}>Edit project</button></div><div className="project-task-section"><h3>Next actions</h3>{openTasks.map(task => <TaskRow key={task.id} task={task} onEdit={() => onEditTask(task)} onFocus={() => startTimer({ taskId: task.id, title: task.title, duration: 25 })} />)}{!openTasks.length && <p className="muted-copy">No open tasks. Add the next meaningful action.</p>}</div>{doneTasks.length > 0 && <details className="completed-section"><summary><CheckCircle2 size={15} />{doneTasks.length} completed tasks</summary>{doneTasks.map(task => <TaskRow key={task.id} task={task} compact onEdit={() => onEditTask(task)} />)}</details>}</section>}</div> : <EmptyState icon={<FolderKanban />} title={`No ${status} projects`} body="Projects connect a concrete outcome to the smaller tasks and sessions that get it done." action={<button className="button primary" onClick={onNewProject}><Plus size={16} />Create project</button>} />}
  </div>
}
