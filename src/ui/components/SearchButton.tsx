import { ZenSearch as Search } from "../zen-icons.js";
import { HeaderButton } from "./HeaderButton.js";

export interface SearchButtonProps {
  /** Focus id — the owner wires it into its focus graph with `onSelect` as the node's onSelect. */
  id: string;
  onSelect: () => void;
  /** Just the magnifier, no "Search" label (Home's top-right corner). */
  iconOnly?: boolean;
}

/**
 * Opens the global Search screen. A button, not a text field: search always
 * covers the whole playlist, so it lives on its own screen rather than in a
 * header next to a category it doesn't filter.
 */
export function SearchButton({ id, onSelect, iconOnly }: SearchButtonProps): JSX.Element {
  return <HeaderButton id={id} label="Search" icon={Search} onSelect={onSelect} iconOnly={iconOnly} />;
}
