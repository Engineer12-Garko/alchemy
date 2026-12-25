import { Outlet, NavLink, useNavigate } from 'react-router-dom'
import { useEffect, useState, type FormEvent } from 'react'
import './AppLayout.css'
import Icon from '../components/Icon'
import { apiRequest, ApiError, AUTH_ENABLED, clearAccessToken } from '../services/api_client'
import { getStoredTheme, persistTheme, type Theme } from '../theme'

interface Account { display_name?: string; full_name?: string; email: string }
interface Course { id: number; code: string; name: string; subject: string }

const navigation = [
  { path: '/', icon: 'home', label: 'Home' },
  { path: '/ai-tutor', icon: 'chat', label: 'Tutor' },
  { path: '/quiz', icon: 'quiz', label: 'Practice' },
  { path: '/diagnosis', icon: 'psychology', label: 'Diagnosis' },
  { path: '/resources', icon: 'folder_open', label: 'Materials' },
  { path: '/study-planner', icon: 'calendar_month', label: 'Planner' },
  { path: '/progress', icon: 'monitoring', label: 'Progress' },
  { path: '/settings', icon: 'settings', label: 'Settings' },
]

const mobilePrimary = navigation.filter((item) => ['/', '/ai-tutor', '/quiz', '/resources'].includes(item.path))

export default function AppLayout() {
  const navigate = useNavigate()
  const [account, setAccount] = useState<Account | null>(null)
  const [courses, setCourses] = useState<Course[]>([])
  const [selectedCourseId, setSelectedCourseId] = useState('')
  const [courseFormOpen, setCourseFormOpen] = useState(false)
  const [courseCode, setCourseCode] = useState('')
  const [courseName, setCourseName] = useState('')
  const [courseError, setCourseError] = useState('')
  const [collapsed, setCollapsed] = useState(false)
  const [drawerOpen, setDrawerOpen] = useState(false)
  const [theme, setTheme] = useState<Theme>(() => getStoredTheme())
  const [isMobile, setIsMobile] = useState(() => window.matchMedia('(max-width: 900px)').matches)
  const selectedCourse = courses.find((course) => String(course.id) === selectedCourseId) ?? courses[0]

  useEffect(() => {
    let active = true
    Promise.all([
      apiRequest<Account>('/auth/me'),
      apiRequest<Course[]>('/courses'),
    ]).then(([user, courseList]) => {
      if (!active) return
      setAccount(user)
      setCourses(courseList)
      setSelectedCourseId((current) => current || String(courseList[0]?.id ?? ''))
    }).catch((reason: unknown) => {
      if (active && !(reason instanceof ApiError && reason.status === 401)) {
        setCourseError(reason instanceof Error ? reason.message : 'Unable to load account workspace data')
      }
    })
    return () => { active = false }
  }, [])

  useEffect(() => {
    const media = window.matchMedia('(max-width: 900px)')
    const update = () => setIsMobile(media.matches)
    update()
    media.addEventListener('change', update)
    return () => media.removeEventListener('change', update)
  }, [])

  useEffect(() => {
    if (!drawerOpen) return
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setDrawerOpen(false)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [drawerOpen])

  const createCourse = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setCourseError('')
    try {
      const course = await apiRequest<Course>('/courses', {
        method: 'POST',
        body: JSON.stringify({ code: courseCode.trim(), name: courseName.trim(), subject: '' }),
      })
      setCourses((current) => [...current, course])
      setSelectedCourseId(String(course.id))
      setCourseCode('')
      setCourseName('')
      setCourseFormOpen(false)
    } catch (reason) {
      setCourseError(reason instanceof Error ? reason.message : 'Unable to create course')
    }
  }

  const toggleTheme = () => {
    const next = theme === 'dark' ? 'light' : 'dark'
    persistTheme(next)
    setTheme(next)
  }

  const signOut = () => {
    clearAccessToken()
    navigate('/auth', { replace: true })
  }

  const closeDrawer = () => setDrawerOpen(false)

  const sidebar = (
    <>
      <div className="sidebar__main">
        <div className="brand-row">
          <NavLink className="brand" to="/" onClick={closeDrawer}>
            <span className="brand__mark">A</span>
            <span className="brand__name">
              <strong>Alchemy</strong>
              <small>Academic Studio</small>
            </span>
          </NavLink>
          <button
            aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            className="icon-btn sidebar-collapse"
            onClick={() => setCollapsed((value) => !value)}
            type="button"
          >
            <Icon name={collapsed ? 'left_panel_open' : 'left_panel_close'} />
          </button>
        </div>

        <div className="course-select">
          <label className="course-select__text">
            <small>Course</small>
            <select
              aria-label="Select course"
              onChange={(event) => setSelectedCourseId(event.target.value)}
              value={selectedCourse ? String(selectedCourse.id) : ''}
            >
              {courses.length === 0 && <option value="">No course yet</option>}
              {courses.map((course) => (
                <option key={course.id} value={course.id}>{course.code}: {course.name}</option>
              ))}
            </select>
          </label>
          <button
            aria-label={courseFormOpen ? 'Cancel adding course' : 'Add course'}
            className="icon-btn"
            onClick={() => setCourseFormOpen((open) => !open)}
            type="button"
          >
            <Icon name={courseFormOpen ? 'close' : 'add'} />
          </button>
        </div>
        {courseFormOpen && (
          <form className="sidebar-course-form" onSubmit={(event) => void createCourse(event)}>
            <input aria-label="Course code" onChange={(event) => setCourseCode(event.target.value)} placeholder="Course code" required value={courseCode} />
            <input aria-label="Course name" onChange={(event) => setCourseName(event.target.value)} placeholder="Course name" required value={courseName} />
            <button className="btn-primary" type="submit">Save course</button>
          </form>
        )}
        {courseError && <p className="sidebar-course-error" role="alert">{courseError}</p>}

        <nav aria-label="Main navigation" className="side-nav">
          {navigation.map((item) => (
            <NavLink
              aria-label={item.label}
              key={item.label}
              title={item.label}
              to={item.path}
              onClick={closeDrawer}
              className={({ isActive }) => `side-nav__item${isActive ? ' is-active' : ''}`}
            >
              <Icon name={item.icon} />
              <span>{item.label}</span>
            </NavLink>
          ))}
        </nav>
      </div>

      <div className="sidebar__footer">
        <button className="theme-toggle" onClick={toggleTheme} type="button">
          <Icon name={theme === 'dark' ? 'light_mode' : 'dark_mode'} />
          <span>{theme === 'dark' ? 'Light theme' : 'Dark theme'}</span>
        </button>
        <button className="profile-card" type="button" onClick={() => { closeDrawer(); navigate('/settings') }}>
          <span className="profile-card__avatar">{(account?.display_name ?? account?.full_name ?? 'A').slice(0, 1)}</span>
          <span className="profile-card__copy">
            <strong>{account?.display_name ?? account?.full_name ?? 'Account'}</strong>
            <small>{account?.email ?? ''}</small>
          </span>
        </button>
        {AUTH_ENABLED && (
          <button aria-label="Sign out" className="layout-signout" onClick={signOut} type="button">
            <Icon name="logout" />
            <span>Sign out</span>
          </button>
        )}
      </div>
    </>
  )

  return (
    <div className={`studio-shell${collapsed ? ' is-collapsed' : ''}${drawerOpen ? ' is-drawer-open' : ''}`}>
      <a className="skip-link" href="#main-content">Skip to content</a>
      {!isMobile && <aside className="sidebar" aria-label="Workspace sidebar">{sidebar}</aside>}

      {drawerOpen && <button aria-label="Close navigation" className="drawer-backdrop" onClick={closeDrawer} type="button" />}
      {isMobile && drawerOpen && (
        <aside className="mobile-drawer is-open" aria-label="Mobile navigation">
          {sidebar}
        </aside>
      )}

      <div className="workspace">
        <header className="topbar">
          <button aria-expanded={drawerOpen} aria-label="Open navigation" className="icon-btn mobile-menu" onClick={() => setDrawerOpen(true)} type="button">
            <Icon name="menu" />
          </button>
          {selectedCourse && (
            <span className="topbar__course">
              <span className="topbar__course-dot" />
              {selectedCourse.code} · {selectedCourse.name}
            </span>
          )}
          <div className="topbar__actions">
            <button aria-label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'} className="icon-btn" onClick={toggleTheme} type="button">
              <Icon name={theme === 'dark' ? 'light_mode' : 'dark_mode'} />
            </button>
            <button aria-label="Study planner" className="icon-btn" onClick={() => navigate('/study-planner')} type="button">
              <Icon name="event_upcoming" />
            </button>
            <button aria-label="User profile" className="topbar__avatar" onClick={() => navigate('/settings')} type="button">
              {(account?.display_name ?? account?.full_name ?? 'A').slice(0, 1)}
            </button>
          </div>
        </header>

        <main className="main-content" id="main-content">
          <Outlet context={{ courseId: selectedCourse?.id ?? null }} />
        </main>
      </div>

      {isMobile && <nav aria-label="Primary" className="bottom-nav">
        {mobilePrimary.map((item) => (
          <NavLink
            aria-label={item.label}
            className={({ isActive }) => `bottom-nav__item${isActive ? ' is-active' : ''}`}
            key={item.path}
            to={item.path}
          >
            <Icon name={item.icon} />
            <span>{item.label}</span>
          </NavLink>
        ))}
        <button aria-label="More destinations" className="bottom-nav__item" onClick={() => setDrawerOpen(true)} type="button">
          <Icon name="more_horiz" />
          <span>More</span>
        </button>
      </nav>}
    </div>
  )
}
