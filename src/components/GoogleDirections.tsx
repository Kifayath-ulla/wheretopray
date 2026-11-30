import { GOOGLE_DIRECTIONS_LABEL, googleDirectionsUrl } from "@/lib/directions";
import { IconDirections } from "./ui/Icons";

export default function GoogleDirections({ place, className, icon = false }: {
  place: Parameters<typeof googleDirectionsUrl>[0];
  className: string;
  icon?: boolean;
}) {
  const href = googleDirectionsUrl(place);
  if (!href) return null;
  return (
    <a className={className} href={href} target="_blank" rel="noopener noreferrer">
      {icon && <IconDirections className="h-4 w-4 shrink-0" />}<span>{GOOGLE_DIRECTIONS_LABEL}</span>
    </a>
  );
}
