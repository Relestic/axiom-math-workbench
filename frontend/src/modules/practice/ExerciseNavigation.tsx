import { RefreshCw, Undo2 } from "lucide-react";
import type { Exercise } from "../../domain/types";
import {
  exerciseSelectionValue,
  isGeneratedExercise,
  selectExercise,
  useAlternateExerciseSelection,
} from "./selection";

export function groupExercises(choices: Exercise[]) {
  return {
    generated: choices.filter(isGeneratedExercise),
    parameters: choices
      .filter((item) => !isGeneratedExercise(item) && item.coefficient >= 2)
      .sort((a, b) => a.coefficient - b.coefficient),
  };
}

type NavigationProps = {
  exercise: Exercise;
  groups: ReturnType<typeof groupExercises>;
};

export function ExerciseSwitch({
  exercise,
  groups: { generated, parameters },
  notify,
}: NavigationProps & { notify: (message: string) => void }) {
  const alternate = useAlternateExerciseSelection(exercise.topicId);
  if (!parameters.length) return null;

  const onGenerated = isGeneratedExercise(exercise);
  // Catalog order is oldest first. Older installations only saved the active
  // question, so offer the newest available one until a return target exists.
  const returnTo = generated.find((item) => item.id === alternate) ?? generated.at(-1);
  const parameter = onGenerated
    ? parameters.find((item) => exerciseSelectionValue(item) === alternate) ?? parameters[0]
    : parameters.find((item) => item.coefficient > exercise.coefficient) ?? parameters[0];

  function open(target: Exercise) {
    selectExercise(target.topicId, exerciseSelectionValue(target));
    notify(isGeneratedExercise(target) ? "已返回生成题" : "已切换到参数题");
  }

  return (
    <div className="button-row">
      {!onGenerated && returnTo && (
        <button type="button" className="btn" onClick={() => open(returnTo)} title={returnTo.shortTitle || returnTo.title}>
          <Undo2 size={15} />
          返回生成题
        </button>
      )}
      <button type="button" className="btn primary" onClick={() => open(parameter)}>
        <RefreshCw size={15} />
        切换参数题
      </button>
    </div>
  );
}

export function ExercisePicker({ exercise, groups: { generated, parameters } }: NavigationProps) {
  if (!generated.length) return null;
  function choose(id: string) {
    const target = generated.find((item) => item.id === id) ?? parameters.find((item) => item.id === id);
    if (target) selectExercise(target.topicId, exerciseSelectionValue(target));
  }
  const options = generated.map((item, index) => (
    <option key={item.id} value={item.id}>
      {generated.length > 1 && `${index + 1}. `}
      {item.shortTitle || item.title}
    </option>
  ));
  return (
    <label className="field-label">
      选择练习题
      <select value={exercise.id} onChange={(event) => choose(event.target.value)}>
        {parameters.length ? (
          <>
            <optgroup label={`生成题（${generated.length}）`}>{options}</optgroup>
            <optgroup label="参数题">
              {parameters.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.shortTitle || item.title}
                </option>
              ))}
            </optgroup>
          </>
        ) : (
          options
        )}
      </select>
    </label>
  );
}
