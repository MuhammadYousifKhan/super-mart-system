import { Component, type ErrorInfo, type ReactNode } from 'react';
import { AlertTriangle, LayoutDashboard, RefreshCw } from 'lucide-react';
import { Button } from '@/components/ui/button';

/** A page's code file could not be downloaded (server stopped, app updated, connection lost). */
function isChunkLoadError(error: Error | null): boolean {
  const text = `${error?.name || ''} ${error?.message || ''}`;
  return /dynamically imported module|Importing a module script failed|error loading dynamically|ChunkLoadError|Loading chunk .* failed/i.test(text);
}

const RELOAD_FLAG = 'showroom.chunkReloadAt';

/**
 * Catches a crash inside one page so the rest of the app (sidebar, top bar) keeps working, and shows
 * what went wrong instead of a blank screen. If a page's code could not be downloaded, the app
 * reloads itself once (that fixes it after an update or a restarted server).
 */
export class PageErrorBoundary extends Component<{ children: ReactNode; resetKey: string }, { error: Error | null }> {
  state: { error: Error | null } = { error: null };

  static getDerivedStateFromError(error: Error) {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('Page crashed:', error, info.componentStack);
    if (isChunkLoadError(error)) {
      const last = Number(sessionStorage.getItem(RELOAD_FLAG) || 0);
      if (Date.now() - last > 30000) {
        sessionStorage.setItem(RELOAD_FLAG, String(Date.now()));
        window.location.reload();
      }
    }
  }

  componentDidUpdate(prev: { resetKey: string }) {
    if (prev.resetKey !== this.props.resetKey && this.state.error) this.setState({ error: null });
  }

  render() {
    const { error } = this.state;
    if (!error) return this.props.children;
    const chunk = isChunkLoadError(error);
    return (
      <div className="mx-auto flex max-w-xl flex-col items-center px-6 py-20 text-center">
        <div className="mb-5 flex h-14 w-14 items-center justify-center rounded-2xl bg-destructive/10 text-destructive">
          <AlertTriangle className="h-7 w-7" />
        </div>
        <h1 className="text-xl font-semibold tracking-tight">{chunk ? 'This page could not be loaded' : 'Something went wrong on this page'}</h1>
        <p className="mt-2 text-[14px] text-muted-foreground">
          {chunk
            ? 'The app could not download this page. If you run it with "npm run dev", make sure that window is still open, then reload.'
            : 'Your data is safe: nothing was lost. Reload the page; if it happens again, send the message below to support.'}
        </p>
        <pre className="mt-5 max-h-40 w-full overflow-auto rounded-lg border bg-muted/50 p-3 text-left font-mono text-[12px] text-muted-foreground">
          {error.message || String(error)}
        </pre>
        <div className="mt-6 flex gap-2">
          <Button variant="outline" onClick={() => (window.location.hash = '#/dashboard')}>
            <LayoutDashboard className="h-4 w-4" /> Dashboard
          </Button>
          <Button onClick={() => window.location.reload()}>
            <RefreshCw className="h-4 w-4" /> Reload
          </Button>
        </div>
      </div>
    );
  }
}
