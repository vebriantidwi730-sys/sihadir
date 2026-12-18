import { useState } from 'react';
import { AdminWorkspace } from './components/AdminWorkspace';
import { AppLayout } from './components/AppLayout';
import { DosenWorkspace } from './components/DosenWorkspace';
import { LoginPage } from './components/LoginPage';
import { StudentWorkspace } from './components/StudentWorkspace';
import { ToastProvider } from './components/UiPrimitives';
import { setAuthToken } from './lib/api';
import type { AuthUser } from './types';

function SihadirApp() {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [activeTab, setActiveTab] = useState<string>('dashboard');

  const handleLoginSuccess = (authenticatedUser: AuthUser) => {
    setUser(authenticatedUser);
    setActiveTab('dashboard');
  };

  const handleLogout = () => {
    setAuthToken(null);
    setUser(null);
    setActiveTab('dashboard');
  };

  if (!user) {
    return <LoginPage onSuccess={handleLoginSuccess} />;
  }

  return (
    <AppLayout
      user={user}
      activeTab={activeTab}
      onTabChange={setActiveTab}
      onLogout={handleLogout}
    >
      {user.role === 'admin' && (
        <AdminWorkspace activeTab={activeTab} onNavigate={setActiveTab} />
      )}
      {user.role === 'dosen' && (
        <DosenWorkspace activeTab={activeTab} onNavigate={setActiveTab} />
      )}
      {user.role === 'mahasiswa' && (
        <StudentWorkspace activeTab={activeTab} onNavigate={setActiveTab} />
      )}
    </AppLayout>
  );
}

export default function App() {
  return (
    <ToastProvider>
      <SihadirApp />
    </ToastProvider>
  );
}
