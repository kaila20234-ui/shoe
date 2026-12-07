import { useEffect, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '../../shared/api/client';
import { Button, EmptyState, Input, Spinner, useToast } from '../../shared/ui';
import type { AdminStoreSettings } from '../../shared/settings';
import { publicStoreSettingsQueryKey } from '../../shared/settings';
import { Section } from '../components/ui';

const settingsQueryKey = ['admin', 'store-settings'];

export function AdminSettingsPage() {
  const queryClient = useQueryClient();
  const toast = useToast();
  const settingsQuery = useQuery({
    queryKey: settingsQueryKey,
    queryFn: async () => (await api.get<AdminStoreSettings>('/admin/settings')).data,
  });
  const [settings, setSettings] = useState<AdminStoreSettings | null>(null);

  useEffect(() => {
    if (settingsQuery.data) setSettings(settingsQuery.data);
  }, [settingsQuery.data]);

  const saveMutation = useMutation({
    mutationFn: async (updates: AdminStoreSettings) => (
      await api.patch<AdminStoreSettings>('/admin/settings', updates)
    ).data,
    onSuccess: (updatedSettings) => {
      setSettings(updatedSettings);
      queryClient.setQueryData(settingsQueryKey, updatedSettings);
      void queryClient.invalidateQueries({ queryKey: publicStoreSettingsQueryKey });
      toast.success('Store settings saved.');
    },
    onError: (error) => toast.error(error instanceof Error ? error.message : 'Unable to save settings.'),
  });

  if (settingsQuery.isPending) return <Spinner />;
  if (settingsQuery.isError) {
    return (
      <Section title="Settings">
        <EmptyState title="Unable to load store settings">
          <Button type="button" variant="secondary" onClick={() => void settingsQuery.refetch()}>Retry</Button>
        </EmptyState>
      </Section>
    );
  }
  if (!settings) return <Spinner />;
  const currentSettings = settings;

  function update<K extends keyof AdminStoreSettings>(key: K, value: AdminStoreSettings[K]) {
    setSettings((current) => current ? { ...current, [key]: value } : current);
  }

  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    saveMutation.mutate(currentSettings);
  }

  return (
    <Section title="Store settings">
      <form className="admin-form" onSubmit={save}>
        <fieldset className="admin-form-section">
          <legend>Store profile</legend>
          <p className="admin-form-section__hint">These details are shown to customers in the storefront and contact page.</p>
          <div className="admin-form-section__grid">
            <label>Store name<Input required maxLength={100} value={settings.storeName} onChange={(event) => update('storeName', event.target.value)} /></label>
            <label>Support email<Input type="email" maxLength={254} value={settings.supportEmail} onChange={(event) => update('supportEmail', event.target.value)} /></label>
            <label>Support phone<Input type="tel" maxLength={40} value={settings.supportPhone} onChange={(event) => update('supportPhone', event.target.value)} /></label>
            <label className="is-wide">Support address<Input maxLength={300} value={settings.supportAddress} onChange={(event) => update('supportAddress', event.target.value)} /></label>
          </div>
        </fieldset>

        <fieldset className="admin-form-section">
          <legend>Payment methods</legend>
          <p className="admin-form-section__hint">Disabled methods are hidden at checkout and rejected by the server.</p>
          <div className="admin-form-section__grid">
            <label className="admin-inline-label"><input type="checkbox" checked={settings.paystackEnabled} onChange={(event) => update('paystackEnabled', event.target.checked)} /> Paystack online payments</label>
            <label className="admin-inline-label"><input type="checkbox" checked={settings.payOnDeliveryEnabled} onChange={(event) => update('payOnDeliveryEnabled', event.target.checked)} /> Pay on delivery</label>
          </div>
        </fieldset>

        <fieldset className="admin-form-section">
          <legend>Email and newsletter</legend>
          <p className="admin-form-section__hint">Account verification, password reset, and order emails remain enabled. Newsletter signup controls marketing-email subscriptions.</p>
          <label className="admin-inline-label"><input type="checkbox" checked={settings.newsletterEnabled} onChange={(event) => update('newsletterEnabled', event.target.checked)} /> Accept newsletter signups</label>
          <p className="admin-form-section__hint">The subscriber list is available under <Link to="/admin/subscribers">Subscribers</Link>.</p>
        </fieldset>

        <fieldset className="admin-form-section">
          <legend>Security</legend>
          <p className="admin-form-section__hint">Pausing registrations does not affect existing accounts. Rate limits and email verification remain active.</p>
          <label className="admin-inline-label"><input type="checkbox" checked={settings.customerRegistrationEnabled} onChange={(event) => update('customerRegistrationEnabled', event.target.checked)} /> Allow new customer registrations</label>
        </fieldset>

        <div className="admin-form-footer">
          <span>SMTP credentials and payment keys are managed securely in server environment variables.</span>
          <Button type="submit" disabled={saveMutation.isPending}>{saveMutation.isPending ? 'Saving…' : 'Save settings'}</Button>
        </div>
      </form>
    </Section>
  );
}
