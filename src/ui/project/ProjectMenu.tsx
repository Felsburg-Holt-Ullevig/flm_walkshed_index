import { IconChevronDown } from '../icons';
import { MenuButton } from '../layout/MenuButton';

export function ProjectMenu({ onAction }: { onAction: (action: 'new' | 'open' | 'save') => void }) {
  return (
    <MenuButton
      id="project-menu"
      label="Project"
      trigger={
        <>
          Project <IconChevronDown size={16} />
        </>
      }
      triggerClassName="header-link header-menu-button"
      items={[
        { label: 'New Project', run: () => onAction('new') },
        { label: 'Open Project…', run: () => onAction('open') },
        { label: 'Save Project', run: () => onAction('save') },
      ]}
    />
  );
}
