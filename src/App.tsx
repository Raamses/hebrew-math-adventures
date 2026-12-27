import { useState, useEffect, lazy, Suspense } from 'react'
import './i18n'; // Initialize translations
import { MotionConfig } from 'framer-motion'

import { ProfileProvider, useProfile } from './context/ProfileContext'
import { ThemeProvider } from './context/ThemeContext'
import { ProgressProvider } from './context/ProgressContext'
import { QuestProvider } from './context/QuestContext'
import { ProfileSelector } from './components/onboarding/ProfileSelector'
import { ParentGate } from './components/parent/ParentGate'
import { SagaMap } from './components/map/SagaMap'
import { MascotGreeting } from './components/mascot/MascotGreeting'
import type { LearningNode } from './types/learningPath'
import type { ArcadeMode } from './engines/bubble/types'

import { useAnalytics } from './hooks/useAnalytics';

// Gifted-prep section loads on demand (own chunk + content JSON)
const PrepScreen = lazy(() => import('./features/giftedPrep/components/PrepScreen'));

// Secondary views load on demand to keep the entry chunk small
const ParentDashboard = lazy(() => import('./components/parent/ParentDashboard').then(m => ({ default: m.ParentDashboard })));
const PetScreen = lazy(() => import('./components/pet/PetScreen').then(m => ({ default: m.PetScreen })));
const GameOrchestrator = lazy(() => import('./components/GameOrchestrator').then(m => ({ default: m.GameOrchestrator })));

// Shared Suspense fallback for all lazily loaded views
const ViewFallback = () => (
  <div
    className="min-h-screen bg-slate-50 flex items-center justify-center"
    aria-busy="true"
    role="status"
  >
    <div className="size-10 rounded-full border-4 border-slate-200 border-t-slate-500 motion-safe:animate-spin" />
  </div>
);

const AppContent = () => {
  const { logEvent } = useAnalytics();

  // Log app open on mount
  useEffect(() => {
    logEvent('app_open', { page_title: 'App Entry' });
  }, [logEvent]);

  const { profile, logout } = useProfile();
  const [view, setView] = useState<'select' | 'map' | 'game' | 'parent' | 'pet' | 'prep'>('select');
  const [showParentGate, setShowParentGate] = useState(false);
  // Track which screen opened the parent gate so we can return there on exit
  const [parentGateOrigin, setParentGateOrigin] = useState<'select' | 'map'>('select');
  const [selectedNode, setSelectedNode] = useState<LearningNode | null>(null);
  const [arcadeMode, setArcadeMode] = useState<ArcadeMode | undefined>(undefined);
  const [dailyChallengeMode, setDailyChallengeMode] = useState<string | undefined>(undefined);
  const [dailyChallengeTarget, setDailyChallengeTarget] = useState<number | undefined>(undefined);
  const [showGreeting, setShowGreeting] = useState(false);

  console.log('App Render:', { view, profileId: profile?.id, selectedNode });

  // Derived View State (replaces synchronization effect)
  let effectiveView = view;
  if (!profile && view !== 'parent') {
    effectiveView = 'select';
  } else if (profile && view === 'select') {
    effectiveView = 'map';
    // Show greeting when a profile is first selected
    if (!showGreeting) {
      setShowGreeting(true);
    }
  }

  // Warm the game chunk while the child is on the map (most likely next view)
  useEffect(() => {
    if (effectiveView === 'map') {
      void import('./components/GameOrchestrator').catch(() => undefined);
    }
  }, [effectiveView]);

  const handleNodeSelect = (node: LearningNode) => {
    if (!profile) return;
    setSelectedNode(node);
    setView('game');
  };

  const handleArcadeMode = (mode?: ArcadeMode, dailyMode?: string, dailyTarget?: number) => {
    if (!profile) return;
    setSelectedNode(null); // Explicitly null for Free Play
    setArcadeMode(mode);
    setDailyChallengeMode(dailyMode);
    setDailyChallengeTarget(dailyTarget);
    setView('game');
  };

  const handleGameExit = () => {
    setView('map');
    setSelectedNode(null);
    setArcadeMode(undefined);
    setDailyChallengeMode(undefined);
    setDailyChallengeTarget(undefined);
  };

  const handleLogout = () => {
    logout();
    setView('select');
    setSelectedNode(null);
    setShowGreeting(false);
  };

  // Parent gate access from ProfileSelector (onboarding)
  const handleParentAccessFromSelector = () => {
    setParentGateOrigin('select');
    setShowParentGate(true);
  };

  // Parent gate access from SagaMap (in-game)
  const handleParentAccessFromMap = () => {
    setParentGateOrigin('map');
    setShowParentGate(true);
  };

  // Parent gate success — enter the dashboard
  const handleParentGateSuccess = () => {
    setShowParentGate(false);
    setView('parent');
  };

  // Exit parent dashboard — return to the screen that opened the gate
  const handleParentExit = () => {
    if (parentGateOrigin === 'map' && profile) {
      setView('map');
    } else {
      setView('select');
    }
  };

  if (effectiveView === 'parent') {
    return (
      <Suspense fallback={<ViewFallback />}>
        <ParentDashboard onExit={handleParentExit} />
      </Suspense>
    );
  }

  if (effectiveView === 'pet') {
    return (
      <Suspense fallback={<ViewFallback />}>
        <PetScreen onBack={() => setView('map')} />
      </Suspense>
    );
  }

  if (effectiveView === 'prep' && profile?.giftedPrepEnabled) {
    return (
      <Suspense fallback={<ViewFallback />}>
        <PrepScreen onExit={() => setView('map')} />
      </Suspense>
    );
  }

  if (!profile) {
    return (
      <>
        <ProfileSelector onParentAccess={handleParentAccessFromSelector} />
        {showParentGate && (
          <ParentGate
            origin={parentGateOrigin}
            onSuccess={handleParentGateSuccess}
            onCancel={() => setShowParentGate(false)}
          />
        )}
      </>
    );
  }

  if (effectiveView === 'map') {
    return (
      <>
        {showGreeting && profile && (
          <MascotGreeting
            mascotId={profile.mascotId}
            streak={profile.streak || 0}
            onDismiss={() => setShowGreeting(false)}
          />
        )}
        <SagaMap
          onNodeSelect={handleNodeSelect}
          onLogout={handleLogout}
          onArcadeMode={handleArcadeMode}
          onOpenPet={() => setView('pet')}
          onOpenPrep={() => setView('prep')}
          onParentAccess={handleParentAccessFromMap}
        />
        {showParentGate && (
          <ParentGate
            origin={parentGateOrigin}
            activeMascot={profile.mascotId}
            onSuccess={handleParentGateSuccess}
            onCancel={() => setShowParentGate(false)}
          />
        )}
      </>
    );
  }

  // Map Node to Legacy Level for Orchestrator compatibility
  // In the future, Orchestrator should take 'node' directly
  let effectiveLevel = 1; // Default to Level 1 for practice if unrelated to node

  if (selectedNode) {
    if (selectedNode.type === 'SENSORY') {
      effectiveLevel = -1; // Sentinel for Sensory Mode
    } else if (selectedNode.targetLevel) {
      effectiveLevel = selectedNode.targetLevel;
    }
  }

  if (effectiveView === 'game') {
    return (
      <Suspense fallback={<ViewFallback />}>
        <GameOrchestrator
          onExit={handleGameExit}
          targetLevel={effectiveLevel}
          node={selectedNode}
          arcadeMode={arcadeMode}
          dailyChallengeMode={dailyChallengeMode}
          dailyChallengeTarget={dailyChallengeTarget}
        />
      </Suspense>
    );
  }

  // Fallback / Loading / Error State
  // This prevents accidental rendering of the Game during transitions
  return null;
};

const App = () => {
  return (
    <MotionConfig reducedMotion="user">
      <ProfileProvider>
        <ProgressProvider>
          <QuestProvider>
            <ThemeProvider>
              <AppContent />
            </ThemeProvider>
          </QuestProvider>
        </ProgressProvider>
      </ProfileProvider>
    </MotionConfig>
  );
}

export default App;
