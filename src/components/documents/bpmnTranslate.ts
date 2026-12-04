// The BPMN editor's own words (bpmn-js palette and context menu) in Ukrainian; the
// interface is Ukrainian with an English switch (D29). A phrase not listed stays in
// English. `{name}` placeholders are filled the way bpmn-js fills them.

const UK: Record<string, string> = {
  "Activate hand tool": "Рука — рухати полотно",
  "Activate lasso tool": "Ласо — виділити кілька",
  "Activate create/remove space tool": "Додати чи прибрати місце",
  "Activate global connect tool": "Зʼєднати елементи",
  "Create start event": "Початкова подія",
  "Create intermediate/boundary event": "Проміжна подія",
  "Create end event": "Кінцева подія",
  "Create gateway": "Шлюз",
  "Create task": "Задача",
  "Create data object reference": "Обʼєкт даних",
  "Create data store reference": "Сховище даних",
  "Create expanded sub-process": "Підпроцес",
  "Create pool/participant": "Пул (учасник)",
  "Create group": "Група",
  "Append end event": "Додати кінцеву подію",
  "Append gateway": "Додати шлюз",
  "Append task": "Додати задачу",
  "Append intermediate/boundary event": "Додати проміжну подію",
  "Append receive task": "Додати задачу отримання",
  "Append message intermediate catch event": "Додати подію-повідомлення",
  "Append timer intermediate catch event": "Додати подію-таймер",
  "Append condition intermediate catch event": "Додати подію-умову",
  "Append conditional intermediate catch event": "Додати подію-умову",
  "Append signal intermediate catch event": "Додати подію-сигнал",
  "Append compensation activity": "Додати компенсаційну дію",
  "Add text annotation": "Додати примітку",
  "Add lane above": "Доріжка вище",
  "Add lane below": "Доріжка нижче",
  "Divide into two lanes": "Поділити на дві доріжки",
  "Divide into three lanes": "Поділити на три доріжки",
  "Change element": "Змінити тип",
  "Delete": "Видалити",
  "Connect to other element": "Зʼєднати з іншим елементом",
  "Connect using association": "Зʼєднати асоціацією",
  "Connect using data input association": "Зʼєднати вхідними даними",
};

export function translateFor(locale: string) {
  return function translate(template: string, replacements: Record<string, string> = {}): string {
    const phrase = locale === "uk" ? UK[template] ?? template : template;
    return phrase.replace(/{([^}]+)}/g, (_, key: string) => replacements[key] ?? `{${key}}`);
  };
}

// The bpmn-js module that replaces its default `translate`.
export function translateModule(locale: string) {
  return { translate: ["value", translateFor(locale)] };
}
