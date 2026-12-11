import type { RefObject } from 'react';
import { Dialog } from './Dialog';

export function HelpDialog({
  dialog,
  onClose,
}: {
  dialog: RefObject<HTMLDialogElement | null>;
  onClose: () => void;
}) {
  return (
    <Dialog dialog={dialog} titleId="help-title" onClose={onClose}>
      <h2 id="help-title">Help</h2>
      <h3>Quick Start</h3>
      <ol>
        <li>
          Select Add Point, then click the map. Or select Add by Coordinates to type a latitude and
          longitude, or Upload File to add points from a CSV, GeoJSON or KML file.
        </li>
        <li>Set the walk time under Walkshed Settings.</li>
        <li>Select Generate Walksheds.</li>
        <li>
          Use the Project menu to save your points and settings to a file and open them later.
        </li>
      </ol>
      <h3>Keyboard Shortcuts</h3>
      <table>
        <caption className="visually-hidden">Keyboard shortcuts</caption>
        <tbody>
          <tr>
            <th scope="row">Esc</th>
            <td>Stop adding points, or close a menu or dialog</td>
          </tr>
          <tr>
            <th scope="row">Ctrl+Z (⌘Z on Mac)</th>
            <td>Undo</td>
          </tr>
          <tr>
            <th scope="row">Ctrl+Shift+Z or Ctrl+Y</th>
            <td>Redo</td>
          </tr>
        </tbody>
      </table>
      <h3>About</h3>
      <p>Results are experimental and not authoritative.</p>
      <p className="build">Build {__APP_COMMIT__}</p>
      <footer>
        <button type="button" className="button" onClick={() => dialog.current?.close()}>
          Close
        </button>
      </footer>
    </Dialog>
  );
}
