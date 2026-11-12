import { Extension, type ExtensionContext } from 'shared';

/**
 * H0rizon ships its own SPA (panel.ofekassiag.com); this extension adds no UI to the stock panel
 * (old.ofekassiag.com). The frontend part exists only because Calagopus requires it.
 */
class ComOfekassiagH0rizonExtension extends Extension {
  public cardConfigurationPage: React.FC | null = null;
  public cardComponent: React.FC | null = null;
  public cardPreviewComponent: React.FC | null = null;
  public cardIcon: React.ReactNode = null;

  public initialize(_ctx: ExtensionContext): void {}
}

export default new ComOfekassiagH0rizonExtension();
