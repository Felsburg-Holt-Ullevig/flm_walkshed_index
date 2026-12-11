import { type ReactNode, useEffect, useRef, useState } from 'react';
import { IconMenu } from '../icons';
import { METHODOLOGY_URL, USER_GUIDE_URL } from '../links';
import { HelpDialog } from './HelpDialog';

export function AppHeader({ children, project }: { children: ReactNode; project: ReactNode }) {
  const [menu, setMenu] = useState(false);
  const header = useRef<HTMLElement>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const menuTrigger = useRef<HTMLButtonElement>(null);
  const help = useRef<HTMLButtonElement>(null);
  const returnFocus = useRef<HTMLButtonElement | null>(null);
  useEffect(() => {
    if (!menu) return;
    const outside = (event: PointerEvent) => {
      if (event.target instanceof Element && event.target.closest('dialog[open]')) return;
      if (event.target instanceof Node && !header.current?.contains(event.target)) {
        setMenu(false);
        menuTrigger.current?.focus();
      }
    };
    document.addEventListener('pointerdown', outside);
    return () => document.removeEventListener('pointerdown', outside);
  }, [menu]);
  return (
    <>
      {/* biome-ignore lint/a11y/noStaticElementInteractions: Escape closes the header disclosure from any descendant. */}
      <header
        ref={header}
        className="app-header"
        onKeyDown={(event) => {
          if (event.key === 'Escape' && menu) {
            event.stopPropagation();
            setMenu(false);
            menuTrigger.current?.focus();
          }
        }}
      >
        <div className="app-brand">
          <img
            className="app-brand__logo"
            src={`${import.meta.env.BASE_URL}cdot-logo.png`}
            alt="Colorado Department of Transportation"
            width={3044}
            height={667}
          />
          <h1>First/Last Mile Walkshed Index</h1>
        </div>
        {children}
        <button
          ref={menuTrigger}
          type="button"
          className="header-menu-trigger"
          aria-label="Menu"
          aria-expanded={menu}
          aria-controls="header-menu"
          onClick={() => setMenu(!menu)}
        >
          <IconMenu size={20} />
        </button>
        <nav
          className="header-nav"
          id="header-menu"
          aria-label="Project, Help and Documentation"
          data-open={menu}
        >
          <ul>
            <li>{project}</li>
            <li>
              <button
                ref={help}
                type="button"
                className="header-link"
                aria-haspopup="dialog"
                onClick={() => {
                  returnFocus.current = menu ? menuTrigger.current : help.current;
                  setMenu(false);
                  dialog.current?.showModal();
                }}
              >
                Help
              </button>
            </li>
            <li>
              <a className="header-link" href={METHODOLOGY_URL} target="_blank" rel="noopener">
                Methodology<span className="visually-hidden"> (opens in a new tab)</span>
              </a>
            </li>
            <li>
              <a className="header-link" href={USER_GUIDE_URL} target="_blank" rel="noopener">
                User Guide<span className="visually-hidden"> (opens in a new tab)</span>
              </a>
            </li>
          </ul>
        </nav>
      </header>
      <HelpDialog dialog={dialog} onClose={() => returnFocus.current?.focus()} />
    </>
  );
}
