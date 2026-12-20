import { useEffect, useRef, useState } from 'react';
import { Link, NavLink, useLocation } from 'react-router-dom';
import {
  Bell,
  CalendarClock,
  Check,
  ChevronDown,
  Clock,
  Home,
  Map as MapIcon,
  Menu,
  MessageCircle,
  Moon,
  Settings,
  Snowflake,
  Sun,
  User,
  X,
} from 'lucide-react';
import aqiLogoUrl from '../../assets/aqi-logo.svg';
import { useAppContext } from '../../contexts/AppContext';
import type { AppTheme } from '../../utils/aqiLabels';

const ALL_NAV_LINKS = [
  { to: '/', label: 'Overview', shortLabel: 'Home', end: true, Icon: Home },
  { to: '/best-time', label: 'Best Time', shortLabel: 'Best Time', end: false, Icon: Clock },
  { to: '/forecast', label: 'Forecast', shortLabel: 'Forecast', end: false, Icon: CalendarClock },
  { to: '/explore', label: 'Explore Map', shortLabel: 'Map', end: false, Icon: MapIcon },
  { to: '/history', label: 'Historical Trends', shortLabel: 'History', end: false, Icon: Clock },
  { to: '/assistant', label: 'Ask AI', shortLabel: 'Ask AI', end: false, Icon: MessageCircle },
];

const DESKTOP_NAV_LINKS = ALL_NAV_LINKS.filter((l) => l.to !== '/assistant');
const MOBILE_TAB_LINKS = ALL_NAV_LINKS.filter((l) => l.to !== '/history');

const THEME_OPTIONS: Array<{
  id: AppTheme;
  shortLabel: string;
  desktopLabel: string;
  label: string;
  subtitle: string;
  swatch: string;
}> = [
  {
    id: 'light',
    shortLabel: 'Light',
    desktopLabel: 'Light',
    label: 'Light Theme',
    subtitle: 'Bold daylight contrast',
    swatch: '#0c6b63',
  },
  {
    id: 'dark',
    shortLabel: 'Dark',
    desktopLabel: 'Dark',
    label: 'Dark Theme',
    subtitle: 'Low-glare midnight slate',
    swatch: '#101d2b',
  },
  {
    id: 'festive',
    shortLabel: 'Winter',
    desktopLabel: 'Winter · Xmas',
    label: 'Winter & Christmas',
    subtitle: 'Snow crystals & holiday glow',
    swatch: '#c81e1e',
  },
];

export function Navbar() {
  const {
    theme,
    setTheme,
    selectedLocation,
    userProfile,
    setLoginModalOpen,
    visibleAlertEvaluations,
  } = useAppContext();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [themeMenuOpen, setThemeMenuOpen] = useState(false);
  const themeMenuRef = useRef<HTMLDivElement>(null);
  const themeTriggerRef = useRef<HTMLButtonElement>(null);
  const triggeredCount = visibleAlertEvaluations.filter((e) => e.triggered).length;

  const trimClass = theme === 'festive' ? 'festive-header-trim' : '';
  const currentThemeOpt =
    THEME_OPTIONS.find((opt) => opt.id === theme) ?? THEME_OPTIONS[0];

  useEffect(() => {
    if (!themeMenuOpen) return;

    function handlePointerDown(event: PointerEvent) {
      if (
        themeMenuRef.current &&
        event.target instanceof Node &&
        !themeMenuRef.current.contains(event.target)
      ) {
        setThemeMenuOpen(false);
      }
    }

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        setThemeMenuOpen(false);
        themeTriggerRef.current?.focus();
      }
    }

    document.addEventListener('pointerdown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [themeMenuOpen]);

  return (
    <header
      className={`glass-header-bar sticky top-0 z-30 shadow-sm ${trimClass}`}
    >
      <div className="mx-auto flex max-w-[1380px] items-center justify-between gap-2 px-3 py-2.5 sm:gap-3 sm:px-6 sm:py-3 lg:px-8">
        {/* Left: Logo + App Name (+ compact city pill on phone) */}
        <div className="min-w-0 shrink-0 flex items-center gap-2 sm:gap-2.5">
          <NavLink
            to="/"
            className="flex min-w-0 items-center gap-2 text-[var(--text-primary)] sm:gap-2.5"
          >
            <img
              src={aqiLogoUrl}
              alt=""
              aria-hidden="true"
              width={36}
              height={36}
              className="h-8 w-8 shrink-0 rounded-[10px] shadow-sm sm:h-9 sm:w-9"
            />
            <span className="min-w-0">
              <span className="block truncate whitespace-nowrap text-sm font-bold tracking-tight sm:text-base">
                Clear Air Window
              </span>
              <span className="block truncate text-[11px] font-medium text-[var(--text-muted)] md:hidden">
                {selectedLocation.name}
              </span>
            </span>
          </NavLink>
        </div>

        {/* Desktop Navigation: pushed right with generous open empty space behind the logo */}
        <nav
          aria-label="Primary"
          className="hidden items-center justify-end gap-1 lg:ml-auto lg:flex lg:gap-1.5 lg:pr-2.5 xl:gap-2 xl:pr-3"
        >
          {DESKTOP_NAV_LINKS.map((link) => (
            <NavLink
              key={link.to}
              to={link.to}
              end={link.end}
              className={({ isActive }) =>
                `inline-flex shrink-0 whitespace-nowrap items-center rounded-[10px] px-2.5 py-1.5 text-sm font-medium transition ${
                  isActive
                    ? 'bg-[var(--accent-soft)] text-[var(--accent)] font-semibold'
                    : 'text-[var(--text-secondary)] hover:bg-[var(--bg-surface-alt)] hover:text-[var(--text-primary)]'
                }`
              }
            >
              <span>{link.label}</span>
            </NavLink>
          ))}
        </nav>

        {/* Right: Controls */}
        <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
          <span
            className="hidden h-5 w-px bg-[var(--border-subtle)] lg:inline-block"
            aria-hidden="true"
          />
          <span className="hidden whitespace-nowrap text-xs font-medium text-[var(--text-muted)] md:inline">
            {selectedLocation.name}
          </span>

          {/* Theme Mode Dropdown (mobile + desktop) */}
          <div ref={themeMenuRef} className="relative">
            <button
              ref={themeTriggerRef}
              type="button"
              onClick={() => {
                setMobileOpen(false);
                setThemeMenuOpen((open) => !open);
              }}
              aria-expanded={themeMenuOpen}
              aria-controls="header-theme-menu"
              aria-label={`Change mode (current: ${currentThemeOpt.label})`}
              className={`inline-flex h-9 items-center gap-1.5 rounded-[10px] border px-2.5 text-xs font-semibold shadow-sm transition sm:h-8 sm:px-3 ${
                theme === 'festive'
                  ? 'border-[#dc2626] bg-[#fee2e2] text-[#991b1b]'
                  : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-primary)] hover:bg-[var(--bg-surface-soft)]'
              }`}
            >
              {theme === 'light' && <Sun className="h-4 w-4 shrink-0 text-[var(--accent)] sm:h-3.5 sm:w-3.5" aria-hidden="true" />}
              {theme === 'dark' && <Moon className="h-4 w-4 shrink-0 text-[var(--accent)] sm:h-3.5 sm:w-3.5" aria-hidden="true" />}
              {theme === 'festive' && <Snowflake className="h-4 w-4 shrink-0 text-[#c81e1e] sm:h-3.5 sm:w-3.5" aria-hidden="true" />}
              <span className="sm:hidden">{currentThemeOpt.shortLabel}</span>
              <span className="hidden sm:inline">{currentThemeOpt.desktopLabel}</span>
              <ChevronDown
                className={`h-3.5 w-3.5 shrink-0 opacity-75 transition-transform ${
                  themeMenuOpen ? 'rotate-180' : ''
                }`}
                aria-hidden="true"
              />
            </button>

            {themeMenuOpen && (
              <div
                id="header-theme-menu"
                role="group"
                aria-label="Select mode"
                className="absolute right-0 top-[calc(100%+8px)] z-50 w-64 space-y-1 rounded-[16px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-2 shadow-xl"
              >
                <p className="px-2.5 pb-1 pt-0.5 text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                  Modes
                </p>
                {THEME_OPTIONS.map((opt) => {
                  const active = theme === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => {
                        setTheme(opt.id);
                        setThemeMenuOpen(false);
                      }}
                      aria-pressed={active}
                      className={`flex min-h-[44px] w-full items-center justify-between gap-2.5 rounded-[12px] px-2.5 py-2 text-left transition ${
                        active
                          ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                          : 'text-[var(--text-primary)] hover:bg-[var(--bg-surface-alt)]'
                      }`}
                    >
                      <span className="flex min-w-0 items-center gap-2.5">
                        <span
                          className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-[10px] text-white"
                          style={{ backgroundColor: opt.swatch }}
                          aria-hidden="true"
                        >
                          {opt.id === 'light' && <Sun className="h-4 w-4" />}
                          {opt.id === 'dark' && <Moon className="h-4 w-4" />}
                          {opt.id === 'festive' && <Snowflake className="h-4 w-4" />}
                        </span>
                        <span className="min-w-0">
                          <span className="block truncate text-xs font-bold">{opt.label}</span>
                          <span className="block truncate text-[11px] text-[var(--text-muted)]">
                            {opt.subtitle}
                          </span>
                        </span>
                      </span>
                      {active && <Check className="h-4 w-4 shrink-0" aria-hidden="true" />}
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          <NavLink
            to="/settings"
            aria-label="Alerts and settings"
            title="Alerts & Settings"
            className={({ isActive }) =>
              `relative inline-flex h-9 w-9 items-center justify-center rounded-[10px] border transition sm:h-8 sm:w-8 ${
                isActive
                  ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]'
                  : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-sm hover:bg-[var(--bg-surface-soft)]'
              }`
            }
          >
            <Bell className="h-4 w-4 sm:h-3.5 sm:w-3.5" aria-hidden="true" />
            {triggeredCount > 0 && (
              <span
                className="absolute -right-1 -top-1 inline-flex h-4 min-w-[16px] items-center justify-center rounded-full bg-[#16A34A] px-1 text-[10px] font-bold text-white"
                aria-label={`${triggeredCount} active alert`}
              >
                {triggeredCount}
              </span>
            )}
          </NavLink>

          <button
            type="button"
            onClick={() => setLoginModalOpen(true)}
            aria-label={userProfile ? `Account profile for ${userProfile.first_name}` : 'Sign in or set profile'}
            className="hidden h-8 items-center gap-1.5 rounded-[10px] border border-[var(--border-subtle)] bg-[var(--bg-surface-alt)] px-2.5 text-xs font-medium text-[var(--text-primary)] transition hover:bg-[var(--bg-surface-soft)] sm:inline-flex"
          >
            <User className="h-3.5 w-3.5 text-[var(--accent)]" aria-hidden="true" />
            <span>{userProfile ? userProfile.first_name : 'Sign In'}</span>
          </button>

          <NavLink
            to="/settings"
            aria-label="Settings"
            title="Settings"
            className="hidden h-8 w-8 items-center justify-center rounded-[10px] border border-[var(--border-subtle)] bg-[var(--bg-surface-alt)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] sm:inline-flex"
          >
            <Settings className="h-3.5 w-3.5" aria-hidden="true" />
          </NavLink>

          <button
            type="button"
            onClick={() => {
              setThemeMenuOpen(false);
              setMobileOpen((v) => !v);
            }}
            aria-expanded={mobileOpen}
            aria-label="Toggle navigation menu"
            className="inline-flex h-9 w-9 items-center justify-center rounded-[10px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-sm lg:hidden"
          >
            {mobileOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
          </button>
        </div>
      </div>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="border-t border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 py-3.5 shadow-lg lg:hidden">
          <nav aria-label="Mobile" className="grid grid-cols-2 gap-2">
            {DESKTOP_NAV_LINKS.map((link) => (
              <NavLink
                key={link.to}
                to={link.to}
                end={link.end}
                onClick={() => setMobileOpen(false)}
                className={({ isActive }) =>
                  `inline-flex min-h-[44px] items-center rounded-[10px] px-3 py-2 text-sm font-medium ${
                    isActive
                      ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                      : 'text-[var(--text-secondary)] hover:bg-[var(--bg-surface-alt)]'
                  }`
                }
              >
                {link.label}
              </NavLink>
            ))}
            <NavLink
              to="/settings"
              onClick={() => setMobileOpen(false)}
              className={({ isActive }) =>
                `inline-flex min-h-[44px] items-center rounded-[10px] px-3 py-2 text-sm font-medium ${
                  isActive
                    ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                    : 'text-[var(--text-secondary)] hover:bg-[var(--bg-surface-alt)]'
                }`
              }
            >
              Settings &amp; Alerts
            </NavLink>
          </nav>

          <div className="mt-3 flex flex-wrap items-center justify-between gap-2.5 border-t border-[var(--border-subtle)] pt-3 sm:hidden">
            <button
              type="button"
              onClick={() => {
                setMobileOpen(false);
                setLoginModalOpen(true);
              }}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-[10px] border border-[var(--border-subtle)] bg-[var(--bg-surface-alt)] px-3 text-xs font-semibold text-[var(--text-primary)]"
            >
              <User className="h-3.5 w-3.5 text-[var(--accent)]" aria-hidden="true" />
              <span>{userProfile ? `${userProfile.first_name}'s Account` : 'Sign In'}</span>
            </button>
          </div>
        </div>
      )}
    </header>
  );
}

/** Fixed thumb-friendly bottom navigation bar for phones and narrow viewports. */
export function MobileBottomNav() {
  const { pathname } = useLocation();
  const [homeScrolledSection, setHomeScrolledSection] = useState<string>('/');

  useEffect(() => {
    if (pathname !== '/') {
      return;
    }

    let rafId = 0;

    const computeActiveHomeSection = () => {
      rafId = 0;
      const triggerY = Math.max(140, window.innerHeight * 0.45);
      const mapEl = document.getElementById('home-section-map');
      const forecastEl = document.getElementById('home-section-forecast');
      const bestTimeEl = document.getElementById('home-section-best-time');

      let next = '/';
      if (mapEl && mapEl.getBoundingClientRect().top <= triggerY) {
        next = '/explore';
      } else if (forecastEl && forecastEl.getBoundingClientRect().top <= triggerY) {
        next = '/forecast';
      } else if (bestTimeEl && bestTimeEl.getBoundingClientRect().top <= triggerY) {
        next = '/best-time';
      }

      setHomeScrolledSection((prev) => (prev === next ? prev : next));
    };

    const scheduleCheck = () => {
      if (rafId) return;
      rafId = window.requestAnimationFrame(computeActiveHomeSection);
    };

    computeActiveHomeSection();
    window.addEventListener('scroll', scheduleCheck, { passive: true });
    window.addEventListener('resize', scheduleCheck, { passive: true });

    const observer =
      typeof MutationObserver !== 'undefined'
        ? new MutationObserver(scheduleCheck)
        : null;
    observer?.observe(document.body, { childList: true, subtree: true });

    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
      window.removeEventListener('scroll', scheduleCheck);
      window.removeEventListener('resize', scheduleCheck);
      observer?.disconnect();
    };
  }, [pathname]);

  const activeMobileRoute = pathname === '/' ? homeScrolledSection : pathname;

  return (
    <nav
      aria-label="Mobile quick navigation"
      className="glass-bottom-bar mobile-bottom-nav-safe fixed inset-x-0 bottom-0 z-40 px-2 pt-1.5 shadow-[0_-6px_22px_rgba(16,29,43,0.14)] lg:hidden"
    >
      <div className="mx-auto grid max-w-lg grid-cols-5 gap-1">
        {MOBILE_TAB_LINKS.map((item) => {
          const Icon = item.Icon;
          const isActive = item.end
            ? activeMobileRoute === item.to
            : activeMobileRoute === item.to || activeMobileRoute.startsWith(`${item.to}/`);

          return (
            <Link
              key={item.to}
              to={item.to}
              aria-current={isActive ? 'page' : undefined}
              onClick={() => {
                if (item.to === '/' && pathname === '/') {
                  window.scrollTo({ top: 0, behavior: 'smooth' });
                } else {
                  window.scrollTo({ top: 0, behavior: 'auto' });
                }
              }}
              style={isActive ? { backgroundColor: 'var(--glass-active-pill)' } : undefined}
              className={`relative flex min-h-[48px] flex-col items-center justify-center gap-0.5 rounded-xl px-1 py-1 text-[11px] transition ${
                isActive
                  ? 'font-bold text-[var(--accent)] shadow-sm after:absolute after:inset-x-3 after:top-0 after:border-t-[3px] after:border-[var(--accent)]'
                  : 'font-medium text-[var(--text-primary)] opacity-75 hover:opacity-100'
              }`}
            >
              <Icon className="h-[18px] w-[18px] shrink-0" aria-hidden="true" />
              <span className="truncate leading-none">{item.shortLabel}</span>
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
