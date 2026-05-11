import { Music, Users, Disc, Shirt, Info } from "lucide-react";

interface DetailItem {
  title?: string;
  description?: string;
  label?: string;
  value?: string;
}

interface DetailsSectionProps {
  danceStyles?: unknown[];
  instructors?: unknown[];
  djs?: unknown[];
  dressCode?: string;
  customDetails?: unknown[];
}

function toStringArray(arr: unknown[]): string[] {
  return arr.filter((x): x is string => typeof x === "string");
}

function toDetailItems(arr: unknown[]): DetailItem[] {
  return arr.filter((x): x is DetailItem => typeof x === "object" && x !== null);
}

export default function DetailsSection({
  danceStyles = [],
  instructors = [],
  djs = [],
  dressCode,
  customDetails = [],
}: DetailsSectionProps) {
  const styles = toStringArray(danceStyles);
  const instructorList = toStringArray(instructors);
  const djList = toStringArray(djs);
  const details = toDetailItems(customDetails);

  return (
    <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
      {styles.length > 0 && (
        <div className="space-y-3">
          <div className="flex items-center gap-2 text-primary">
            <Music className="h-5 w-5" />
            <h3 className="font-semibold text-lg">Dance Styles</h3>
          </div>
          <ul className="space-y-2">
            {styles.map((style, idx) => (
              <li key={`${style}-${String(idx)}`} className="flex items-center gap-2">
                <span className="w-1.5 h-1.5 rounded-full bg-primary" />
                {style}
              </li>
            ))}
          </ul>
        </div>
      )}

      {instructorList.length > 0 && (
        <div className="space-y-3">
          <div className="flex items-center gap-2 text-primary">
            <Users className="h-5 w-5" />
            <h3 className="font-semibold text-lg">Instructors</h3>
          </div>
          <ul className="space-y-2">
            {instructorList.map((instructor, idx) => (
              <li key={`${instructor}-${String(idx)}`} className="flex items-center gap-2">
                <span className="w-1.5 h-1.5 rounded-full bg-primary" />
                {instructor}
              </li>
            ))}
          </ul>
        </div>
      )}

      {djList.length > 0 && (
        <div className="space-y-3">
          <div className="flex items-center gap-2 text-primary">
            <Disc className="h-5 w-5" />
            <h3 className="font-semibold text-lg">DJs</h3>
          </div>
          <ul className="space-y-2">
            {djList.map((dj, idx) => (
              <li key={`${dj}-${String(idx)}`} className="flex items-center gap-2">
                <span className="w-1.5 h-1.5 rounded-full bg-primary" />
                {dj}
              </li>
            ))}
          </ul>
        </div>
      )}

      {dressCode && (
        <div className="space-y-3">
          <div className="flex items-center gap-2 text-primary">
            <Shirt className="h-5 w-5" />
            <h3 className="font-semibold text-lg">Dress Code</h3>
          </div>
          <p>{dressCode}</p>
        </div>
      )}

      {details.map((detail, idx) => {
        const title = detail.title ?? detail.label ?? "";
        const description = detail.description ?? detail.value ?? "";
        return (
          <div key={`${title}-${String(idx)}`} className="space-y-3">
            <div className="flex items-center gap-2 text-primary">
              <Info className="h-5 w-5" />
              <h3 className="font-semibold text-lg">{title}</h3>
            </div>
            <p>{description}</p>
          </div>
        );
      })}
    </div>
  );
}
