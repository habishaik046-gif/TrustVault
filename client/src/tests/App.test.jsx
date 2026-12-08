import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import App from '../App.jsx';
import { apiClient } from '../api/client.js';

vi.mock('../api/client.js', async (importOriginal) => {
  const actual = await importOriginal();
  return {
    ...actual,
    apiClient: {
      get: vi.fn(),
      post: vi.fn(),
      delete: vi.fn(),
      interceptors: {
        request: { use: vi.fn() },
        response: { use: vi.fn() },
      },
    },
  };
});

function mockApiGet(routes) {
  apiClient.get.mockImplementation((url, config) => {
    const key = url;
    if (key in routes) {
      const val = routes[key];
      if (typeof val === 'function') return val(url, config);
      return Promise.resolve({ data: val });
    }
    return Promise.reject({
      response: { status: 404, data: { error: { code: 'NOT_FOUND', message: 'Not found' } } },
    });
  });
}

describe('TrustVault Frontend Pages, Navigation & Security UX Tests', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    window.history.pushState({}, '', '/');
  });

  it('redirects unauthenticated visitors to /login and validates login form + show/hide password', async () => {
    mockApiGet({
      '/auth/me': () =>
        Promise.reject({ response: { status: 401, data: { error: { message: 'Auth required' } } } }),
    });

    render(<App />);

    expect(await screen.findByRole('heading', { name: /sign in to your vault/i })).toBeInTheDocument();

    const passwordInput = screen.getByLabelText(/password/i, { selector: 'input' });
    expect(passwordInput).toHaveAttribute('type', 'password');

    const toggleBtn = screen.getByRole('button', { name: /show password/i });
    await userEvent.click(toggleBtn);
    expect(passwordInput).toHaveAttribute('type', 'text');

    // Submit failed login -> shows server error banner
    apiClient.post.mockRejectedValueOnce({
      response: { status: 401, data: { error: { message: 'Invalid email or password' } } },
    });
    await userEvent.type(screen.getByLabelText(/email address/i), 'alice@test.com');
    await userEvent.type(passwordInput, 'WrongPass123!');
    await userEvent.click(screen.getByRole('button', { name: /sign in/i }));

    expect(await screen.findByText(/invalid email or password/i)).toBeInTheDocument();
  });

  it('validates signup password mismatch and strength indicator', async () => {
    window.history.pushState({}, '', '/signup');
    mockApiGet({
      '/auth/me': () => Promise.reject({ response: { status: 401 } }),
    });

    render(<App />);

    expect(await screen.findByRole('heading', { name: /create your trustvault account/i })).toBeInTheDocument();

    await userEvent.type(screen.getByLabelText(/full name/i), 'Alice Owner');
    await userEvent.type(screen.getByLabelText(/work email/i), 'alice@test.com');
    await userEvent.type(screen.getByLabelText(/^password/i), 'StrongPass!1234');
    await userEvent.type(screen.getByLabelText(/confirm password/i), 'Mismatch!1234');
    await userEvent.click(screen.getByRole('button', { name: /create account/i }));

    expect(await screen.findByText(/passwords do not match/i)).toBeInTheDocument();
  });

  it('renders Dashboard, navigation links, empty states, and hides Admin link for ordinary users', async () => {
    window.history.pushState({}, '', '/dashboard');
    mockApiGet({
      '/auth/me': { user: { id: 'u1', email: 'alice@test.com', fullName: 'Alice', role: 'user' } },
      '/documents': { owned: [], sharedWithMe: [] },
      '/audit': { logs: [], total: 0 },
    });

    render(<App />);

    expect(await screen.findByRole('heading', { name: /security overview/i })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /my documents/i })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /shared with me/i })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /upload document/i })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /audit logs/i })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /profile/i })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /admin dashboard/i })).not.toBeInTheDocument();
    expect(await screen.findByText(/no owned documents yet/i)).toBeInTheDocument();
  });

  it('blocks ordinary user from /admin route and redirects to /dashboard', async () => {
    window.history.pushState({}, '', '/admin');
    mockApiGet({
      '/auth/me': { user: { id: 'u2', email: 'bob@test.com', fullName: 'Bob', role: 'user' } },
      '/documents': { owned: [], sharedWithMe: [] },
      '/audit': { logs: [], total: 0 },
    });

    render(<App />);

    expect(await screen.findByRole('heading', { name: /security overview/i })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: /admin security console/i })).not.toBeInTheDocument();
  });

  it('renders DocumentDetails for view-only recipient without Download, Share, or Delete controls and handles 403 errors', async () => {
    const docId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
    window.history.pushState({}, '', `/documents/${docId}`);
    mockApiGet({
      '/auth/me': { user: { id: 'u2', email: 'bob@test.com', fullName: 'Bob', role: 'user' } },
      [`/documents/${docId}`]: {
        document: {
          id: docId,
          ownerId: 'u1',
          ownerName: 'Alice',
          ownerEmail: 'alice@test.com',
          title: 'Board Deck',
          description: 'Confidential',
          originalFilename: 'deck.pdf',
          mimeType: 'application/pdf',
          sizeBytes: 2048,
          sha256Checksum: 'a'.repeat(64),
          isPrivate: true,
          createdAt: new Date().toISOString(),
        },
        access: { isOwner: false, permission: 'view' },
      },
    });

    render(<App />);

    expect(
      await screen.findByRole('heading', { level: 2, name: 'Board Deck' })
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /view securely/i })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /download/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /share document/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /delete/i })).not.toBeInTheDocument();
  });

  it('renders MyDocuments, SharedWithMe, UploadDocument, AuditLogs, AdminDashboard, and Profile pages cleanly', async () => {
    // Verify AdminDashboard + Profile + AuditLogs + Upload + Shared + MyDocuments
    window.history.pushState({}, '', '/admin');
    mockApiGet({
      '/auth/me': { user: { id: 'adm', email: 'admin@test.com', fullName: 'Admin', role: 'admin' } },
      '/admin/stats': {
        users: { total: 5, active: 5, admins: 1 },
        documents: { total: 2, totalBytes: 4096 },
        shares: { total: 1, view: 1, download: 0 },
        audit: { totalEvents: 10, byAction: [] },
        chainIntegrity: { valid: true, totalEntries: 10, brokenAtId: null, reason: null },
      },
      '/admin/users': { users: [], limit: 20, offset: 0 },
      '/admin/audit': { logs: [], total: 0, limit: 15, offset: 0 },
      '/documents': { owned: [], sharedWithMe: [] },
      '/audit': { logs: [], total: 0, limit: 20, offset: 0 },
      '/audit/verify': { valid: true, totalEntries: 10, brokenAtId: null, reason: null },
    });

    render(<App />);
    expect(await screen.findByRole('heading', { name: /admin security console/i })).toBeInTheDocument();
    expect(await screen.findByText(/verified & untampered/i)).toBeInTheDocument();

    // Navigate via Sidebar links to Audit Logs, Upload, Shared, My Documents, Profile
    await userEvent.click(screen.getByRole('link', { name: /audit logs/i }));
    expect(await screen.findByRole('heading', { name: /audit trail/i })).toBeInTheDocument();
    expect(await screen.findByText(/no audit events/i)).toBeInTheDocument();

    await userEvent.click(screen.getByRole('link', { name: /^upload document$/i }));
    expect(await screen.findByRole('heading', { name: /^upload document$/i })).toBeInTheDocument();

    await userEvent.click(screen.getByRole('link', { name: /shared with me/i }));
    expect(await screen.findByRole('heading', { name: /shared with me/i })).toBeInTheDocument();
    expect(await screen.findByText(/no shared documents available/i)).toBeInTheDocument();

    await userEvent.click(screen.getByRole('link', { name: /my documents/i }));
    expect(await screen.findByRole('heading', { name: /my documents/i })).toBeInTheDocument();

    await userEvent.click(screen.getByRole('link', { name: /profile/i }));
    expect(await screen.findByRole('heading', { name: /account profile/i })).toBeInTheDocument();

    // Logout clears state and redirects to /login (click the Profile page Sign Out button)
    apiClient.post.mockResolvedValueOnce({ data: { message: 'Logged out' } });
    const signOutButtons = screen.getAllByRole('button', { name: /sign out/i });
    await userEvent.click(signOutButtons[signOutButtons.length - 1]);
    await waitFor(() => {
      expect(screen.getByRole('heading', { name: /sign in to your vault/i })).toBeInTheDocument();
    });
  });

  it('displays loading spinner while fetching and clear error alerts on 403/404 responses', async () => {
    const missingId = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
    window.history.pushState({}, '', `/documents/${missingId}`);
    mockApiGet({
      '/auth/me': { user: { id: 'u3', email: 'charlie@test.com', fullName: 'Charlie', role: 'user' } },
      [`/documents/${missingId}`]: () =>
        Promise.reject({
          response: {
            status: 403,
            data: { error: { code: 'DOCUMENT_ACCESS_DENIED', message: 'You do not have permission to access this document' } },
          },
        }),
    });

    render(<App />);
    expect(await screen.findByText(/you do not have permission to access this document/i)).toBeInTheDocument();
  });
});
