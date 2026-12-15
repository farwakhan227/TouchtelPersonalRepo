'use client';
import { useEffect, useState } from 'react';
export function AnnouncementRibbon() {
  const [messages, setMessages] = useState<string[]>([]);
  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      try {
        const response = await fetch('/api/announcements', { cache: 'no-store', signal: controller.signal });
        if (!response.ok) throw new Error('Announcements unavailable');
        const body = await response.json();
        if (!controller.signal.aborted) setMessages(body.messages);
      } catch { if (!controller.signal.aborted) setMessages([]); }
    }
    void load();
    const poll = setInterval(load, 60000);
    return () => { controller.abort(); clearInterval(poll); };
  }, []);
  if (!messages.length) return null;
  const repeated = Array.from({ length: Math.max(1, Math.ceil(4 / messages.length)) }, () => messages).flat();
  return <div className="announcement-ribbon" aria-label={messages.join('. ')}><div className="announcement-ribbon__track" aria-hidden="true">{[0,1].map(group => <div className="announcement-ribbon__group" key={group}>{repeated.map((message, index) => <span key={index}>{message}</span>)}</div>)}</div></div>;
}
