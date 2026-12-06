import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '../../shared/api/client';
import { Badge, Button, EmptyState, Spinner } from '../../shared/ui';
import './maintenance.css';

type MaintenanceStatus = { enabled: boolean };
const maintenanceQueryKey = ['admin', 'maintenance-mode'];

export function MaintenancePage() {
  const queryClient = useQueryClient();
  const statusQuery = useQuery({
    queryKey: maintenanceQueryKey,
    queryFn: async () => (await api.get<MaintenanceStatus>('/admin/settings/maintenance')).data,
  });
  const updateMutation = useMutation({
    mutationFn: async (enabled: boolean) => (
      await api.patch<MaintenanceStatus>('/admin/settings/maintenance', { enabled })
    ).data,
    onSuccess: (status) => {
      queryClient.setQueryData(maintenanceQueryKey, status);
      queryClient.setQueryData(['maintenance-status'], status);
    },
  });

  if (statusQuery.isPending) return <Spinner />;
  if (statusQuery.isError) {
    return <EmptyState title="Unable to load maintenance settings.">
      <Button type="button" variant="secondary" onClick={() => void statusQuery.refetch()}>Retry</Button>
    </EmptyState>;
  }

  const enabled = statusQuery.data.enabled;
  return (
    <section className="shared-page">
      <h1>Maintenance mode</h1>
      <div className="admin-maintenance-card">
        <h2>Storefront availability</h2>
        <p>
          When enabled, customers see a maintenance notice and storefront API requests are paused.
          Admins can continue using the dashboard to turn the store back on.
        </p>
        <Badge tone={enabled ? 'warning' : 'success'}>
          {enabled ? 'Maintenance is on' : 'Store is available'}
        </Badge>
        {updateMutation.error && <p role="alert">{updateMutation.error.message}</p>}
        <div>
          <Button
            type="button"
            variant={enabled ? 'primary' : 'danger'}
            disabled={updateMutation.isPending}
            onClick={() => updateMutation.mutate(!enabled)}
          >
            {updateMutation.isPending
              ? 'Saving...'
              : enabled ? 'Resume storefront' : 'Enable maintenance mode'}
          </Button>
        </div>
      </div>
    </section>
  );
}
