'use client';
import { useState } from 'react';
import type { AnnouncementMessage } from '@/lib/announcements';
export function AnnouncementSettingsForm({ initialMessages }: { initialMessages: AnnouncementMessage[] }) {
  const [messages, setMessages] = useState(initialMessages);
  function move(index: number, direction: number) {
    setMessages(previous => {
      const next = [...previous];
      const target = index + direction;
      if (target < 0 || target >= next.length) return previous;
      [next[index], next[target]] = [next[target], next[index]];
      return next;
    });
  }
  return <form className="admin-form admin-announcements" method="post" action="/api/admin/settings/announcements">
    <input type="hidden" name="messages" value={JSON.stringify(messages)}/>
    <p>Enabled messages scroll in this order. With no enabled messages, the announcement bar is hidden.</p>
    {messages.map((message, index) => <fieldset key={index} className="admin-announcement-card" aria-label={`Message ${index + 1}`}>
      <div className="admin-announcement-fields">
      <label>Message {index + 1}<input required maxLength={300} value={message.text} onChange={event => setMessages(previous => previous.map((item, i) => i === index ? { ...item, text: event.target.value } : item))}/></label>
      <label className="admin-check"><input type="checkbox" checked={message.enabled} onChange={event => setMessages(previous => previous.map((item, i) => i === index ? { ...item, enabled: event.target.checked } : item))}/>Enabled</label>
      </div>
      <div className="admin-form-actions">
        <button className="admin-quiet" type="button" disabled={index === 0} onClick={() => move(index, -1)} aria-label={`Move message ${index + 1} up`}>Move up</button>
        <button className="admin-quiet" type="button" disabled={index === messages.length - 1} onClick={() => move(index, 1)} aria-label={`Move message ${index + 1} down`}>Move down</button>
        <button className="admin-quiet" type="button" onClick={() => setMessages(previous => previous.filter((_, i) => i !== index))}>Delete</button>
      </div>
    </fieldset>)}
    <div className="admin-form-actions">
      <button className="admin-quiet" type="button" disabled={messages.length >= 30} onClick={() => setMessages(previous => [...previous, { text: '', enabled: true }])}>Add message</button>
      <button className="admin-primary" type="submit">Save announcements</button>
    </div>
  </form>;
}
