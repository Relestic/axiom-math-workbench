import { welcome } from "../../data/personal";
import { useCallback, useMemo, useState } from "react";
import { builtinVisuals } from "../../data/offline/cardVisuals";
import {
  offlineClassics,
  offlineCurriculum,
  offlineSources,
} from "../../data/offline";
import type { DataBundleDto } from "../../domain/dto";
import { buildUnits, mapClassicSets } from "../../domain/mappers";
import type { AppData, CurriculumUnit, DataSource, Exercise } from "../../domain/types";

const offlineContent = { units: offlineCurriculum, classics: offlineClassics };

export function useTeachingContent(source: DataSource, localUnits: CurriculumUnit[]) {
  const units = useMemo(() => {
    if (welcome && !localUnits.length) return [welcome];
    return [...offlineContent.units, ...localUnits];
  }, [localUnits]);
  const [serverContent, setServerContent] = useState<
    Pick<AppData, "units" | "classics">
  >({
    units: [],
    classics: [],
  });

  const loadServer = useCallback(
    (
      bundle: Pick<DataBundleDto, "catalog" | "details">,
      exercises: Exercise[],
    ) => {
      const units = buildUnits(
        bundle.catalog,
        bundle.details,
        exercises,
        bundle.catalog.tools,
        offlineSources,
      ).map(unit => ({ ...unit, visual: builtinVisuals[unit.id] }));
      setServerContent({
        units,
        classics: mapClassicSets(
          new Map(bundle.details.map((detail) => [detail.id, detail])),
          offlineClassics,
        ),
      });
      return units;
    },
    [],
  );

  return {
    ...(source === "server" ? serverContent : {units, classics:offlineContent.classics}),
    loadServer,
  };
}
