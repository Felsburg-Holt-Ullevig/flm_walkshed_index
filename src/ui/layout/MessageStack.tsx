import { useState } from 'react';
import { IconClose, IconWarning } from '../icons';
import type { MapMessage } from './messages';

function MessageItem({
  message: { kind, text, strong, action, hidden },
  onDismiss,
}: {
  message: MapMessage;
  onDismiss: () => void;
}) {
  const [dismissed, setDismissed] = useState(false);
  if (dismissed) return null;
  if (hidden) return <div className="visually-hidden">{text}</div>;

  return (
    <div className={`message message--${kind}`}>
      <div className="message__content">
        {(kind === 'warning' || kind === 'error') && <IconWarning />}
        <span>
          {strong && <strong>{strong} </strong>}
          {text}
        </span>
        {action && (
          <button type="button" className="message__action" onClick={action.run}>
            {action.label}
          </button>
        )}
      </div>
      <button
        type="button"
        className="message__dismiss"
        aria-label={kind === 'mode' ? 'Exit add point mode' : `Dismiss message: ${strong ?? text}`}
        onClick={() => {
          setDismissed(true);
          onDismiss();
        }}
      >
        <IconClose />
      </button>
    </div>
  );
}

export function MessageStack({
  messages,
  onDismiss,
}: {
  messages: readonly MapMessage[];
  onDismiss: (id: string) => void;
}) {
  return (
    <div className="map-messages" role="status">
      {messages.map((message) => (
        <MessageItem
          key={`${message.id}-${message.kind}-${message.text}-${message.hidden ?? false}`}
          message={message}
          onDismiss={() => onDismiss(message.id)}
        />
      ))}
    </div>
  );
}
