import React, { useState, useEffect } from 'react';
import { getDb } from '../lib/firebase';
import {
  LayoutDashboard, BookOpen, Calendar, FileText,
  CheckSquare, MessageSquare, Bell, Settings,
  LogOut, ChevronLeft, ChevronRight, Plus, FolderPlus, FilePlus, X, Video, Users
} from 'lucide-react';
import { useAuth } from '../lib/authContext';

interface MenuItem {
  id: string;
  label: string;
  icon: React.ReactNode;
  count?: number;
  subItems?: { label: string; count?: number }[];
}

interface AppSidebarProps {
  onNavigate?: (route: string) => void;
  currentRoute?: string;
  open?: boolean;
  onClose?: () => void;
}

export const AppSidebar: React.FC<AppSidebarProps> = ({ onNavigate, currentRoute = 'dashboard', open = false, onClose }) => {
  const { logout, currentUser } = useAuth();

  // Real identity in the rail header — previously hardcoded demo copy.
  const initials = (currentUser?.name || '')
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .map((part) => part[0])
    .slice(0, 2)
    .join('')
    .toUpperCase() || 'T4';
  const roleLabel = currentUser?.role === 'admin'
    ? 'Administrator'
    : currentUser?.role === 'lecturer'
      ? 'Faculty'
      : 'Learner';

  const isStaff = currentUser?.role === 'lecturer' || currentUser?.role === 'admin';
  const [isExpanded, setIsExpanded] = useState(false);
  const [showCreateFlyout, setShowCreateFlyout] = useState(false);
  const [unreadLectures, setUnreadLectures] = useState(0);
  const [unreadAssignments, setUnreadAssignments] = useState(0);

  useEffect(() => {
    if (!currentUser?.id) return;
    let cancelled = false;
    let unsubscribe: () => void = () => {};

    // Firestore is code-split; only signed-in sessions pay for it.
    (async () => {
      const [{ collection, query, where, onSnapshot }, db] = await Promise.all([
        import('firebase/firestore'),
        getDb(),
      ]);
      if (cancelled) return;
      const q = query(
        collection(db, 'notifications'),
        where('studentId', '==', currentUser.id),
        where('isRead', '==', false),
      );
      unsubscribe = onSnapshot(q, (snap) => {
        let l = 0, a = 0;
        snap.docs.forEach(d => {
          const c = d.data().category;
          if (c === 'lectures') l++;
          if (c === 'assignments') a++;
        });
        setUnreadLectures(l); setUnreadAssignments(a);
      }, () => {});
    })().catch(() => {});

    return () => {
      cancelled = true;
      unsubscribe();
    };
  }, [currentUser?.id]);

  const handleNavigate = (id: string) => {
    onNavigate?.(id);
    onClose?.();
  };

  const primaryMenu: MenuItem[] = [
    { id: 'dashboard', label: "Learner Dashboard", icon: <LayoutDashboard size={20} strokeWidth={2.4} /> },
    { id: 'lectures', label: "Interactive Lectures", icon: <BookOpen size={20} strokeWidth={2.4} /> },
    {
      id: 'assignments',
      label: "Assignments",
      icon: <FileText size={20} strokeWidth={2.4} />,
      subItems: [
        { label: "Drafts", count: unreadAssignments || 3 },
        { label: "Scheduled", count: 1 },
        { label: "Submitted", count: 14 }
      ]
    },
    { id: 'timetable', label: "Class Timetable", icon: <Calendar size={20} strokeWidth={2.4} /> },
    { id: 'register-child', label: "Register a Child", icon: <Users size={20} strokeWidth={2.4} /> },
    ...(isStaff ? [{ id: 'teach/schedule', label: 'Classes & Meet', icon: <Video size={20} strokeWidth={2.4} /> }] : []),
  ];

  const secondaryMenu: MenuItem[] = [
    isStaff
      ? { id: 'teach/attendance', label: "Attendance Register", icon: <CheckSquare size={20} strokeWidth={2.4} /> }
      : { id: 'attendance', label: "Attendance Records", icon: <CheckSquare size={20} strokeWidth={2.4} /> },
    { id: 'discussions', label: "Academic Discussions", icon: <MessageSquare size={20} strokeWidth={2.4} /> },
    { id: 'notices', label: "Announcements", icon: <Bell size={20} strokeWidth={2.4} />, count: 2 },
  ];

  return (
    <>
      {/* Mobile & Tablet Portrait Backdrop Overlay (<= 1024px) */}
      {open && (
        <div
          className="fixed inset-0 bg-black/50 backdrop-blur-xs z-40 lg:hidden transition-opacity"
          onClick={onClose}
          aria-hidden="true"
        />
      )}

      <div className="relative flex app-viewport shrink-0">
        <aside
          onMouseEnter={() => setIsExpanded(true)}
          onMouseLeave={() => { setIsExpanded(false); setShowCreateFlyout(false); }}
          className={`h-full bg-[var(--color-t4c-yellow)] text-[var(--color-t4c-black)] border-r border-[var(--color-t4c-black)]/10 flex flex-col justify-between transition-all duration-300 ease-in-out select-none
            ${isExpanded ? 'w-64' : 'w-16'}
            fixed lg:static inset-y-0 left-0 top-14 sm:top-16 md:top-[70px] lg:top-0 z-40 lg:z-0 shadow-xl lg:shadow-none
            ${open ? 'translate-x-0 !w-64 max-w-[85vw]' : '-translate-x-full lg:translate-x-0'}`}
        >
          <div className="overflow-y-auto overflow-x-hidden flex-1">
            
            {/* Top User Profile Header / Mobile Close */}
            <div className={`p-3 sm:p-4 flex items-center border-b border-[var(--color-t4c-black)]/10 ${(isExpanded || open) ? 'justify-between' : 'justify-center'}`}>
              {/* Collapsed 64px rail has no room for avatar + controls; the
                  avatar reappears as soon as the rail expands (hover/click). */}
              {(isExpanded || open) && (
                <div className="flex items-center gap-3 overflow-hidden">
                  <div className="w-8 h-8 rounded-md bg-[var(--color-t4c-black)] text-white font-mono font-bold flex items-center justify-center text-xs border border-white/20 shrink-0 shadow-xs">
                    {initials}
                  </div>
                  <div className="truncate">
                    <p className="text-xs font-bold leading-none mb-0.5 truncate">{currentUser?.name || 'Signed in'}</p>
                    <p className="font-mono text-[10px] uppercase tracking-wider text-[var(--color-t4c-black)]/60 font-semibold">{roleLabel}</p>
                  </div>
                </div>
              )}

              {/* Desktop Expand Toggle / Mobile Close Button */}
              <div className="flex items-center gap-1">
                {open && (
                  <button
                    onClick={onClose}
                    className="lg:hidden inline-flex items-center justify-center min-h-11 min-w-11 p-2.5 rounded hover:bg-[var(--color-t4c-black)]/10 text-[var(--color-t4c-black)] cursor-pointer"
                    aria-label="Close menu"
                  >
                    <X size={18} />
                  </button>
                )}
                <button
                  onClick={() => setIsExpanded(!isExpanded)}
                  className="p-1.5 rounded hover:bg-[var(--color-t4c-black)]/10 text-[var(--color-t4c-black)] cursor-pointer hidden lg:flex shrink-0 border border-black/5"
                  title={isExpanded ? "Collapse" : "Expand"}
                  aria-label="Toggle sidebar width"
                >
                  {isExpanded ? <ChevronLeft size={16} /> : <ChevronRight size={16} />}
                </button>
              </div>
            </div>

            {/* Action Trigger Block: File Submission */}
            <div className="p-2 sm:p-3 relative">
              <button
                onClick={() => (isExpanded || open) && setShowCreateFlyout(!showCreateFlyout)}
                className={`w-full flex items-center min-h-11 bg-[var(--color-t4c-black)] text-white text-xs font-bold rounded py-2 sm:py-2.5 border border-amber-600 transition-colors cursor-pointer hover:bg-neutral-800 active:scale-98 ${(isExpanded || open) ? 'justify-between px-3' : 'justify-center px-2'}`}
                title="File Submission"
              >
                <div className="flex items-center gap-2">
                  <Plus size={16} strokeWidth={2.6} className="text-[var(--color-t4c-yellow)] shrink-0" />
                  {(isExpanded || open) && <span>File Submission</span>}
                </div>
              </button>

              {/* Floating Action Flyout */}
              {showCreateFlyout && (isExpanded || open) && (
                <div className="absolute top-14 left-2 right-2 sm:left-3 sm:right-3 bg-[var(--color-t4c-black)] text-white border border-neutral-800 rounded shadow-xl p-1.5 space-y-0.5 z-50">
                  <button
                    onClick={() => {
                      setShowCreateFlyout(false);
                      onClose?.();
                      if (isStaff) onNavigate?.('teach/authoring');
                      else onNavigate?.('assignments');
                    }}
                    className="w-full flex items-center gap-2 px-2.5 py-1.5 text-[11px] font-medium hover:bg-white/10 rounded text-left cursor-pointer"
                  >
                    <FilePlus size={12} className="text-amber-400" />
                    <span>{isStaff ? 'Author Assignment' : 'Upload Assignment'}</span>
                  </button>
                  <button
                    onClick={() => {
                      setShowCreateFlyout(false);
                      onClose?.();
                      onNavigate?.('workspace');
                    }}
                    className="w-full flex items-center gap-2 px-2.5 py-1.5 text-[11px] font-medium hover:bg-white/10 rounded text-left cursor-pointer"
                  >
                    <FolderPlus size={12} className="text-amber-400" />
                    <span>Open Class Workspace</span>
                  </button>
                </div>
              )}
            </div>

            {/* Site, PDF marketing (public) */}
            <nav className="px-2 space-y-0.5 mt-1 sm:mt-2">
              {(isExpanded || open) && (
                <p className="px-2 font-mono text-[10px] uppercase tracking-widest text-[var(--color-t4c-black)]/60 font-extrabold mb-1.5">Discover T4C</p>
              )}
              {[
                { id:'', label:'Home' },
                { id:'about', label:'About Us' },
                { id:'how-it-works', label:'How it Works' },
                { id:'curriculum', label:'Curriculum' },
                { id:'learners', label:'Learner Gallery' },
                { id:'admissions', label:'Admissions & Fees' },
                { id:'classroom', label:'T4C Classroom' },
                { id:'faq', label:'FAQ' },
                { id:'contact', label:'Contact' },
                { id:'login', label:'Sign in' },
              ].map(s=>(
                <button
                  key={s.id}
                  onClick={() => handleNavigate(s.id)}
                  className={`w-full flex items-center ${(isExpanded||open)?'px-3 justify-start':'justify-center px-2'} py-3 min-h-11 rounded text-[11px] font-bold transition-colors text-left cursor-pointer ${currentRoute===s.id ? 'bg-white text-[var(--color-t4c-black)] border border-black/10' : 'text-[var(--color-t4c-black)]/80 hover:bg-[var(--color-t4c-black)]/10 border border-transparent'}`}
                >
                  {(isExpanded||open) ? s.label : s.label[0]}
                </button>
              ))}
            </nav>

            {/* Core Registry Menu */}
            <nav className="px-2 space-y-0.5 mt-3">
              {(isExpanded || open) && (
                <p className="px-2 font-mono text-[10px] uppercase tracking-widest text-[var(--color-t4c-black)]/60 font-extrabold mb-1.5">
                  Core Registry
                </p>
              )}
              {primaryMenu.map((item) => {
                const isSelected = currentRoute === item.id;
                return (
                  <div key={item.id} className="space-y-0.5">
                    <button
                      onClick={() => handleNavigate(item.id)}
                      title={item.label}
                      className={`w-full flex items-center ${(isExpanded || open) ? 'justify-between px-3' : 'justify-center px-2'} py-3 min-h-11 rounded text-xs font-bold transition-all border group text-left cursor-pointer ${
                        isSelected
                          ? 'bg-[var(--color-t4c-black)] text-white border-[var(--color-t4c-black)] shadow-xs'
                          : 'text-[var(--color-t4c-black)] border-transparent hover:bg-[var(--color-t4c-black)]/10'
                      }`}
                    >
                      <div className={`flex items-center ${(isExpanded || open) ? 'gap-3' : 'justify-center'}`}>
                        <span className={`${isSelected ? 'text-[var(--color-t4c-yellow)]' : 'text-[var(--color-t4c-black)]'} shrink-0`}>
                          {item.icon}
                        </span>
                        {(isExpanded || open) && <span>{item.label}</span>}
                      </div>
                    </button>

                    {/* Sub-Nested Links */}
                    {item.subItems && isSelected && (isExpanded || open) && (
                      <div className="pl-8 pr-2 py-1 space-y-0.5 border-l border-[var(--color-t4c-black)]/10 ml-5 mt-0.5">
                        {item.subItems.map((sub, sIdx) => (
                          <button
                            key={sIdx}
                            onClick={() => handleNavigate(item.id)}
                            className="w-full flex items-center justify-between py-1 text-[11px] text-[var(--color-t4c-black)]/80 hover:text-[var(--color-t4c-black)] font-medium text-left cursor-pointer"
                          >
                            <span>{sub.label}</span>
                            {sub.count !== undefined && (
                              <span className="font-mono text-[9px] font-bold bg-[var(--color-t4c-green)] text-white px-1 rounded">
                                {sub.count}
                              </span>
                            )}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
            </nav>

            {/* Administration Menu */}
            <nav className="px-2 space-y-0.5 pt-3 sm:pt-4">
              {(isExpanded || open) && (
                <p className="px-2 font-mono text-[10px] uppercase tracking-widest text-[var(--color-t4c-black)]/60 font-extrabold mb-1.5">
                  Administration
                </p>
              )}
              {secondaryMenu.map((item) => (
                <button
                  key={item.id}
                  onClick={() => handleNavigate(item.id)}
                  title={item.label}
                  className={`w-full flex items-center ${(isExpanded || open) ? 'justify-between px-3' : 'justify-center px-2'} py-3 min-h-11 rounded text-xs font-bold transition-all text-left cursor-pointer ${
                    currentRoute === item.id
                      ? 'bg-[var(--color-t4c-black)] text-white shadow-xs'
                      : 'text-[var(--color-t4c-black)]/80 hover:bg-[var(--color-t4c-black)]/10'
                  }`}
                >
                  <div className={`flex items-center ${(isExpanded || open) ? 'gap-3' : 'justify-center'}`}>
                    <span className={`${currentRoute === item.id ? 'text-[var(--color-t4c-yellow)]' : 'text-[var(--color-t4c-black)]'} shrink-0`}>
                      {item.icon}
                    </span>
                    {(isExpanded || open) && <span>{item.label}</span>}
                  </div>
                  {item.count && (isExpanded || open) && (
                    <span className="w-4 h-4 rounded-full bg-[var(--color-t4c-green)] text-white text-[9px] flex items-center justify-center font-mono shrink-0">
                      {item.count}
                    </span>
                  )}
                </button>
              ))}
            </nav>
          </div>

          {/* Bottom Utilities */}
          <div className="p-2 space-y-1 border-t border-[var(--color-t4c-black)]/10 shrink-0">
            <button
              title="System Settings"
              className={`w-full flex items-center ${(isExpanded || open) ? 'px-3' : 'justify-center px-2'} py-3 min-h-11 text-xs font-bold rounded text-[var(--color-t4c-black)]/80 hover:bg-[var(--color-t4c-black)]/10 text-left cursor-pointer`}
            >
              <Settings size={18} strokeWidth={2.4} className="text-[var(--color-t4c-black)] shrink-0" />
              {(isExpanded || open) && <span className="ml-3">System Settings</span>}
            </button>
            <button
              title="Terminate Link - Log out"
              onClick={() => logout()}
              className={`w-full flex items-center ${(isExpanded || open) ? 'px-3' : 'justify-center px-2'} py-3 min-h-11 text-xs font-bold rounded text-red-800 hover:bg-red-900/10 text-left cursor-pointer`}
            >
              <LogOut size={18} strokeWidth={2.4} className="shrink-0" />
              {(isExpanded || open) && <span className="ml-3">Log out</span>}
            </button>
          </div>
        </aside>
      </div>
    </>
  );
};
