"use client";
import { t } from "@orbit/core/i18n";
import { ViewsMenu, type MenuView } from "@/components/module/views-menu";
import { useOrgAction } from "@/components/shell/shown-org";
import { deleteViewAction, renameViewAction, saveViewAction } from "./views-actions";

const BUILT_INS = {
  companies: [
    { label: t("views.allCompanies"), query: "" },
    { label: t("views.myCompanies"), query: "owner=me" },
    { label: t("views.archived"), query: "archived=true" },
  ],
  people: [
    { label: t("views.allPeople"), query: "" },
    { label: t("views.myPeople"), query: "owner=me" },
    { label: t("views.archived"), query: "archived=true" },
  ],
};

/** Binds the saved-views menu to the Directory server actions. `currentQuery` and `views[].query` use the same canonical form (defaults omitted). */
export function DirectoryViewsMenu(props: { module: "companies" | "people"; views: MenuView[]; currentQuery: string; canShare: boolean; scope: string }) {
  const saveView = useOrgAction(saveViewAction);
  const renameView = useOrgAction(renameViewAction);
  const deleteView = useOrgAction(deleteViewAction);
  return (
    <ViewsMenu
      module={props.module}
      scope={props.scope}
      builtIns={BUILT_INS[props.module]}
      views={props.views}
      currentQuery={props.currentQuery}
      canShare={props.canShare}
      onSave={(name, shared) => saveView(props.module, name, shared, props.currentQuery)}
      onRename={renameView}
      onDelete={deleteView}
    />
  );
}
