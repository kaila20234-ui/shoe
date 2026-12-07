import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { api } from '../../shared/api/client';
import type { PageMeta } from '../../shared/types';
import { DataTable, EmptyState, Input, Pagination, Spinner, type TableColumn } from '../../shared/ui';
import { Section } from '../components/ui';

type NewsletterSubscriber = {
  id: string;
  email: string;
  createdAt: string;
};

const emptyMeta: PageMeta = { page: 1, limit: 20, total: 0, totalPages: 0 };

export function SubscribersPage() {
  const [page, setPage] = useState(1);
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const params = useMemo(() => ({
    page,
    limit: 20,
    ...(search ? { q: search } : {}),
  }), [page, search]);
  const subscribersQuery = useQuery({
    queryKey: ['admin', 'newsletter-subscribers', params],
    queryFn: async () => api.get<NewsletterSubscriber[]>('/admin/newsletter/subscribers', { params }),
  });
  const subscribers = subscribersQuery.data?.data ?? [];
  const meta = subscribersQuery.data?.meta ?? emptyMeta;
  const columns = useMemo<TableColumn<NewsletterSubscriber>[]>(() => [
    { key: 'email', header: 'Email address', render: (subscriber) => subscriber.email },
    { key: 'subscribed', header: 'Subscribed', render: (subscriber) => new Date(subscriber.createdAt).toLocaleString() },
  ], []);

  if (subscribersQuery.isPending) return <Spinner />;
  if (subscribersQuery.isError) {
    return (
      <Section title="Newsletter subscribers">
        <EmptyState title="Unable to load subscribers">
          <button className="button" type="button" onClick={() => void subscribersQuery.refetch()}>Retry</button>
        </EmptyState>
      </Section>
    );
  }

  return (
    <Section title="Newsletter subscribers">
      <form
        className="admin-toolbar admin-filter-bar"
        onSubmit={(event) => {
          event.preventDefault();
          setPage(1);
          setSearch(searchInput.trim());
        }}
      >
        <label className="admin-filter-search">
          <span>Find a subscriber</span>
          <Input
            aria-label="Search subscribers"
            placeholder="Search email address"
            value={searchInput}
            onChange={(event) => setSearchInput(event.target.value)}
          />
        </label>
        <button className="button" type="submit">Search</button>
        <span className="admin-filter-hint">{meta.total} subscriber{meta.total === 1 ? '' : 's'}</span>
      </form>
      <DataTable
        columns={columns}
        rows={subscribers}
        getRowKey={(subscriber) => subscriber.id}
        emptyMessage={search ? 'No subscribers match this search.' : 'No newsletter subscribers yet.'}
      />
      <Pagination page={meta.page} totalPages={meta.totalPages} onChange={setPage} />
    </Section>
  );
}
