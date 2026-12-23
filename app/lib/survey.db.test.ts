import { expect, test } from "vitest";

import type { Db } from "./db.server";
import type { AdminSurveyMutation, SurveyQuestionItem } from "./survey";
import {
  applyAdminSurveyMutation,
  getProfileSurveyAnswers,
  listSurveyQuestions,
  saveProfileSurveyAnswers,
} from "./survey.server";
import { addMember, connectTestDb, describeDb } from "./test-db";

describeDb("the Admin survey builder, against Postgres", () => {
  const { inRolledBackTransaction } = connectTestDb();

  const change = (tx: Db, mutation: AdminSurveyMutation) => applyAdminSurveyMutation(tx, true, mutation);
  const all = (tx: Db) => listSurveyQuestions(tx, { includeHidden: true });

  async function addQuestion(tx: Db, label: string): Promise<SurveyQuestionItem> {
    expect(
      await change(tx, {
        action: "add_question",
        label,
        kind: "multi_select",
        helpText: "",
        placeholder: "",
        allowOther: false,
        required: false,
      }),
    ).toMatchObject({ ok: true });
    return (await all(tx)).find((q) => q.label === label)!;
  }

  test("adds a question at the end, edits it, and hides it from members", async () => {
    await inRolledBackTransaction(async (tx) => {
      const added = await addQuestion(tx, "Favourite question?");
      expect((await all(tx)).at(-1)).toEqual(added);
      expect(added.questionKey).toMatch(/^favourite_question_[0-9a-f]{6}$/);

      const { id: questionId, helpText, placeholder } = added;
      const update = { action: "update_question", questionId, helpText, placeholder, allowOther: true, required: true } as const;
      await change(tx, { ...update, label: "Best question?", hidden: true });
      expect((await all(tx)).at(-1)).toMatchObject({ label: "Best question?", allowOther: true, required: true, hidden: true });
      expect((await listSurveyQuestions(tx)).map((q) => q.id)).not.toContain(questionId);

      const missing = "00000000-0000-4000-8000-000000000000";
      expect(await change(tx, { ...update, questionId: missing, label: "Nope", hidden: false })).toMatchObject({ status: 404 });
    });
  });

  test("moves a question past its neighbour, and leaves the first where it is", async () => {
    await inRolledBackTransaction(async (tx) => {
      const order = async () => (await all(tx)).map((q) => q.id);
      const before = await order();

      await change(tx, { action: "move_question", questionId: before[1]!, direction: "up" });
      expect(await order()).toEqual([before[1], before[0], ...before.slice(2)]);
      await change(tx, { action: "move_question", questionId: before[1]!, direction: "down" });
      expect(await order()).toEqual(before);
      await change(tx, { action: "move_question", questionId: before[0]!, direction: "up" });
      expect(await order()).toEqual(before);
    });
  });

  test("adds, hides and restores options", async () => {
    await inRolledBackTransaction(async (tx) => {
      const { id: questionId } = await addQuestion(tx, "Which?");
      const options = async (includeHidden: boolean) =>
        (await listSurveyQuestions(tx, { includeHidden }))
          .find((q) => q.id === questionId)!
          .options.map((o) => o.label);

      await change(tx, { action: "add_option", questionId, label: "This" });
      await change(tx, { action: "add_option", questionId, label: "That" });
      expect(await options(false)).toEqual(["This", "That"]);

      const optionId = (await all(tx)).find((q) => q.id === questionId)!.options[0]!.id;
      await change(tx, { action: "toggle_option_hidden", optionId, hidden: true });
      expect(await options(false)).toEqual(["That"]);
      expect(await options(true)).toEqual(["This", "That"]);

      // Adding a hidden option's label again brings it back rather than making a second one.
      await change(tx, { action: "add_option", questionId, label: "this" });
      expect(await options(false)).toEqual(["This", "That"]);
    });
  });

  test("renaming an option renames it in members' answers, but never onto another option", async () => {
    await inRolledBackTransaction(async (tx) => {
      const { id: questionId } = await addQuestion(tx, "Which?");
      for (const label of ["This", "That"]) await change(tx, { action: "add_option", questionId, label });
      const question = (await all(tx)).find((q) => q.id === questionId)!;
      const optionId = question.options[0]!.id;
      const memberId = await addMember(tx, "answers@example.org");
      await saveProfileSurveyAnswers(tx, memberId, [question], {
        [questionId]: { selectedValues: ["That", "This"], textValue: "", otherText: "" },
      });

      expect(await change(tx, { action: "rename_option", optionId, label: "that" })).toMatchObject({ status: 409 });
      expect(await change(tx, { action: "rename_option", optionId, label: "This one" })).toMatchObject({ ok: true });
      expect((await getProfileSurveyAnswers(tx, memberId))[questionId]!.selectedValues).toEqual(["That", "This one"]);
    });
  });
});
