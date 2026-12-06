import { useQuery } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { api } from '../api/client';
import { Button, Spinner } from '../ui';
import './maintenance.css';

type MaintenanceStatus = { enabled: boolean };

export function CustomerAvailabilityGate({ children }: { children: ReactNode }) {
  const statusQuery = useQuery({
    queryKey: ['maintenance-status'],
    queryFn: async () => (await api.get<MaintenanceStatus>('/maintenance/status')).data,
    refetchInterval: 15000,
  });

  if (statusQuery.isPending) {
    return <main className="maintenance-screen"><Spinner label="Checking store availability" /></main>;
  }

  if (statusQuery.isError) {
    return (
      <main className="maintenance-screen">
        <section className="maintenance-card" role="alert">
          <p className="maintenance-eyebrow">Shoe Store</p>
          <h1>We can't check store availability</h1>
          <p>Please try again in a moment.</p>
          <Button type="button" variant="secondary" onClick={() => void statusQuery.refetch()}>Try again</Button>
        </section>
      </main>
    );
  }

  if (statusQuery.data.enabled) {
    return (
      <main className="maintenance-screen">
        <section className="maintenance-card">
          <p className="maintenance-eyebrow">Shoe Store</p>
          <h1>We'll be back soon</h1>
          <p>We're carrying out some maintenance. Please check back shortly.</p>
        </section>
      </main>
    );
  }

  return children;
}
