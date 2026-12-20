import type { ReactNode } from 'react';
import { motion } from 'framer-motion';
import { useAppContext } from '../../contexts/AppContext';
import { FloatingAskMeWidget } from '../assistant/AiChatWidget';
import { LoginModal } from '../auth/LoginModal';
import { SnowfallOverlay } from '../SnowfallOverlay';
import { Footer } from './Footer';
import { MobileBottomNav, Navbar } from './Navbar';

export function MainLayout({ children }: { children: ReactNode }) {
  const { theme } = useAppContext();

  return (
    <div
      className={`relative flex min-h-screen w-full flex-col overflow-x-clip bg-[var(--bg-canvas)] text-[var(--text-primary)] ${
        theme === 'festive' ? 'festive-canvas-bg' : ''
      }`}
    >
      {theme === 'festive' && <SnowfallOverlay />}

      <div className="relative z-10 flex min-h-screen w-full min-w-0 flex-col">
        <Navbar />

        <motion.main
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.25, ease: 'easeOut' }}
          className="mx-auto w-full min-w-0 max-w-[1280px] flex-1 space-y-8 px-3.5 py-5 sm:space-y-10 sm:px-6 sm:py-8 lg:px-8"
        >
          {children}
        </motion.main>

        <div className="min-w-0 pb-[calc(4.5rem+env(safe-area-inset-bottom,0px))] lg:pb-0">
          <Footer />
        </div>
      </div>

      <MobileBottomNav />
      <FloatingAskMeWidget />
      <LoginModal />
    </div>
  );
}
