/**
 * AI Shopping Assistant (Module 6). The conversation is stored by the server;
 * the browser only remembers which conversation is open in this tab.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { assistantApi, productApi } from '../api/endpoints';
import { ChatMessage } from '../components/ChatMessage';
import { AgentsWorking } from '../components/AgentsWorking';
import { Alert, Button, Spinner, TextInput } from '../components/ui';
import { useAuth } from '../context/AuthContext';
import { timeAgo } from '../lib/format';

const STARTERS = ['Gaming laptop under 200,000', 'Phone with a good camera', 'Compare iPhone 16 and Galaxy S25', 'What is noise cancelling?'];
const PRODUCT_STARTERS = ['Tell me more about it', 'Is it in stock?', 'Show similar products', 'Something cheaper'];
const STORAGE_KEY = 'mice.conversation';

export default function Assistant() {
  const { user, loading: authLoading } = useAuth();
  const userId = user?.id;
  const [params, setParams] = useSearchParams();
  const productId = /^\d+$/.test(params.get('product') || '') ? Number(params.get('product')) : null;

  const [conversationId, setConversationId] = useState(null);
  const [messages, setMessages] = useState([]);
  const [history, setHistory] = useState([]);
  const [product, setProduct] = useState(null);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [opening, setOpening] = useState(false);
  const [error, setError] = useState('');
  const bottom = useRef(null);
  const input = useRef(null);

  const remember = useCallback((id) => {
    setConversationId(id);
    if (id) sessionStorage.setItem(STORAGE_KEY, id);
    else sessionStorage.removeItem(STORAGE_KEY);
  }, []);

  const startNew = useCallback(() => {
    remember(null);
    setMessages([]);
    setError('');
  }, [remember]);

  const open = useCallback(async (id) => {
    setOpening(true);
    setError('');
    try {
      const { conversation } = (await assistantApi.conversation(id)).data;
      setMessages(conversation.messages);
      remember(id);
    } catch (e) {
      startNew(); // deleted, or it belongs to another account
      if (e.status !== 404) setError(e.message);
    } finally {
      setOpening(false);
    }
  }, [remember, startNew]);

  const loadHistory = useCallback(() => {
    if (!userId) return setHistory([]);
    return assistantApi.conversations().then((r) => setHistory(r.data.conversations)).catch(() => {});
  }, [userId]);

  // Continue this tab's conversation, unless the page was opened for a product.
  useEffect(() => {
    if (authLoading) return;
    loadHistory();
    const saved = sessionStorage.getItem(STORAGE_KEY);
    if (productId) startNew();
    else if (saved) open(saved);
  }, [authLoading, loadHistory, open, productId, startNew]);

  useEffect(() => {
    setProduct(null);
    if (!productId) return undefined;
    let cancelled = false;
    productApi.detail(productId).then((r) => !cancelled && setProduct(r.data.product)).catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [productId]);

  useEffect(() => {
    if (messages.length) bottom.current?.scrollIntoView?.({ block: 'end', behavior: 'smooth' });
  }, [messages, busy]);

  async function send(value) {
    const message = value.trim();
    if (!message || busy || opening) return;
    setText('');
    setError('');
    setBusy(true);
    setMessages((m) => [...m, { role: 'user', content: message }]);
    try {
      const { data } = await assistantApi.send({ message, conversationId, productId: product && !messages.length ? product.id : undefined });
      setMessages((m) => [...m, data.message]);
      remember(data.conversationId);
      loadHistory();
    } catch (e) {
      setMessages((m) => m.slice(0, -1));
      setText(message); // nothing was saved, so the customer can send it again
      if (e.status === 404) startNew();
      setError(e.status === 404 ? 'This conversation no longer exists. Send your message again to start a new one.' : e.message);
    } finally {
      setBusy(false);
      input.current?.focus();
    }
  }

  async function remove(id) {
    try {
      await assistantApi.remove(id);
      if (id === conversationId) startNew();
      loadHistory();
    } catch (e) {
      setError(e.message);
    }
  }

  function newConversation() {
    startNew();
    if (productId) setParams({});
    input.current?.focus();
  }

  const last = messages[messages.length - 1];
  const suggestions = busy || opening ? [] : messages.length ? last.quickReplies || [] : product ? PRODUCT_STARTERS : STARTERS;

  return (
    <div className="mx-auto grid max-w-6xl gap-8 px-4 py-8 sm:px-6 lg:grid-cols-[minmax(0,1fr)_16rem]">
      <section aria-labelledby="assistant-heading" className="flex min-h-[70vh] flex-col">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h1 id="assistant-heading" className="display text-3xl">Shopping assistant</h1>
          {messages.length > 0 && <Button variant="secondary" size="sm" onClick={newConversation} disabled={busy}>New conversation</Button>}
        </div>

        <div className="mt-6 flex-1 space-y-5" role="log" aria-label="Conversation" aria-busy={busy}>
          {opening && <div className="flex justify-center py-16 text-muted"><Spinner /></div>}
          {!opening && messages.length === 0 && (
            <div className="max-w-xl text-ink-soft">
              {product ? (
                <p>Ask anything about <Link to={`/products/${product.id}`} className="font-semibold text-teal hover:underline">{product.name}</Link>.</p>
              ) : (
                <p>Describe what you need, ask about a product, or compare two of them. You can add your budget and wishes step by step.</p>
              )}
              <p className="mt-2 text-sm text-muted">Answers come only from the product catalogue.</p>
            </div>
          )}
          {!opening && messages.map((m, i) => <div key={m.id ?? `new-${i}`} className="fade-up"><ChatMessage message={m} /></div>)}
          {busy && (
            <AgentsWorking compact label="The assistant is thinking"
              flow={['orchestrator', 'dialogue_understanding', 'product_knowledge', 'shopping_assistant']} />
          )}
          <div ref={bottom} className="scroll-mb-40" aria-hidden="true" />
        </div>

        <div className="sticky bottom-0 mt-6 bg-paper pb-4 pt-3">
          {error && <Alert tone="error" className="mb-3">{error}</Alert>}
          {suggestions.length > 0 && (
            <ul className="mb-3 flex flex-wrap gap-2" aria-label="Suggested messages">
              {suggestions.map((s) => (
                <li key={s}>
                  <button type="button" onClick={() => send(s)} className="rounded-full border border-line-strong bg-surface px-3 py-1 text-sm text-ink-soft hover:border-teal hover:text-teal">{s}</button>
                </li>
              ))}
            </ul>
          )}
          <form className="flex gap-3" onSubmit={(e) => { e.preventDefault(); send(text); }}>
            <label htmlFor="chat-message" className="sr-only">Message</label>
            <TextInput id="chat-message" ref={input} className="h-12" value={text} maxLength={500} autoComplete="off"
              placeholder="Type your message" onChange={(e) => setText(e.target.value)} />
            <Button type="submit" size="lg" disabled={!text.trim() || busy || opening}>Send</Button>
          </form>
        </div>
      </section>

      <aside aria-labelledby="history-heading">
        <h2 id="history-heading" className="font-semibold">Your conversations</h2>
        {!user && !authLoading && (
          <p className="mt-2 text-sm text-muted">
            <Link to="/login" className="font-semibold text-teal hover:underline">Log in</Link> to keep your conversations.
          </p>
        )}
        {user && history.length === 0 && <p className="mt-2 text-sm text-muted">None yet.</p>}
        <ul className="mt-3 space-y-1">
          {history.map((c) => (
            <li key={c.id} className={`flex items-center rounded-md ${c.id === conversationId ? 'bg-teal-tint' : 'hover:bg-ink/5'}`}>
              <button type="button" disabled={busy} onClick={() => { if (productId) { sessionStorage.setItem(STORAGE_KEY, c.id); setParams({}); } else open(c.id); }}
                aria-current={c.id === conversationId || undefined} className="min-w-0 flex-1 px-3 py-2 text-left">
                <span className="block truncate text-sm font-medium">{c.title}</span>
                <span className="block text-xs text-muted">{timeAgo(c.updatedAt)}</span>
              </button>
              <button type="button" disabled={busy} onClick={() => remove(c.id)} aria-label={`Delete conversation: ${c.title}`}
                className="px-3 py-2 text-muted hover:text-danger">×</button>
            </li>
          ))}
        </ul>
      </aside>
    </div>
  );
}
