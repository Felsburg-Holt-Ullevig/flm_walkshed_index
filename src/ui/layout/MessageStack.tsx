import { IconWarning } from '../icons';
import type { MapMessage } from './messages';

export function MessageStack({ messages }: { messages: readonly MapMessage[] }) {
  return (
    <div className="map-messages" role="status">
      {messages.map(({ id, kind, text, strong, action, hidden }) => (
        <div key={id} className={hidden ? 'visually-hidden' : `message message--${kind}`}>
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
      ))}
    </div>
  );
}
