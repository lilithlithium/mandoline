import { createTranslator } from "../i18n";
import {
	Notice,
	Plugin,
	PluginSettingTab,
	Setting,
	TextAreaComponent,
	type SettingDefinitionItem,
} from "obsidian";
import { formatCategoryLines } from "../grocery/aisle-layout";
import { InventoryManager } from "../grocery/inventory-manager";
import { GroceryListManager } from "../grocery/manager";
import {
	formatStatusValuesInput,
	parseStatusValuesInput,
} from "../grocery/meal-plan-fill";
import { RECIPE_TEMPLATE_TOKEN_HINT } from "../importer/default-template";
import {
	DEFAULT_GI_DICTIONARY,
	validateGiDictionary,
} from "../parser/glycemic";
import {
	DEFAULT_AISLE_LAYOUT_PATH,
	DEFAULT_AISLE_SHOP,
	DEFAULT_AUTO_FILL_STATUS_VALUES,
	DEFAULT_CATEGORY_ORDER,
	DEFAULT_INVENTORY_STATE_PATH,
	DEFAULT_SHOPPING_STATE_PATH,
	MEAL_PLAN_SLOTS,
	normalizeMealPlanSlots,
	PantrySettings,
} from "../settings";
import { CategoryOverride } from "../types";

export interface SettingsHost {
	settings: PantrySettings;
	saveSettings(): Promise<void>;
	manager: GroceryListManager;
	inventoryManager: InventoryManager;
	/** Reload shopping list state from the vault (after the path setting changes). */
	reloadShoppingState(): Promise<void>;
	/** Reload inventory state from the vault (after the path setting changes). */
	reloadInventoryState(): Promise<void>;
	/** Switch which shop's shared aisle order this device uses. */
	setActiveShop(name: string): Promise<void>;
	/** Replace the active shop's shared aisles from textarea lines. */
	setSharedCategoriesFromLines(text: string): Promise<void>;
	/** Replace the active shop's shared name overrides. */
	setSharedOverrides(overrides: CategoryOverride[]): Promise<void>;
	/** Replace this device's extra aisles for the active shop. */
	setLocalCategoriesFromLines(text: string): Promise<void>;
	/** Replace this device's name overrides for the active shop. */
	setLocalOverrides(overrides: CategoryOverride[]): Promise<void>;
	/** Restore the active shop's shared aisle order to the built-in list. */
	resetSharedCategories(): Promise<void>;
	/** Reload the shared layout after its vault path changes. */
	reloadAisleLayout(): Promise<void>;
}

/**
 * Declarative settings tab (Obsidian 1.13+).
 * `getSettingDefinitions()` drives UI and settings search.
 */
export class PantrySettingsTab extends PluginSettingTab {
	constructor(
		plugin: Plugin,
		private readonly host: SettingsHost,
	) {
		super(plugin.app, plugin);
	}
	private t(key: string): string {
		return createTranslator(this.host.settings.language)(key);
	}
	
	getSettingDefinitions(): SettingDefinitionItem[] {
		return [
			{
				type: "group",
				items: [
					{
						name: this.t("settings.language.name"),
						desc: this.t("settings.language.desc"),
						render: (setting) => this.wireLanguage(setting),
					},
					{
						name: this.t("settings.recipeFolders.name"),
						desc: this.t("settings.recipeFolders.desc"),
						render: (setting) => this.wireRecipeFolders(setting),
					},
					{
						name: this.t("settings.selectionProperty.name"),
						desc: this.t("settings.selectionProperty.desc"),
						render: (setting) => this.wireSelectionProperty(setting),
					},
					{
						name: this.t("settings.ingredientsHeading.name"),
						desc: this.t("settings.ingredientsHeading.desc"),
						render: (setting) => this.wireIngredientsHeading(setting),
					},
					{
						name: this.t("settings.instructionsHeading.name"),
						desc: this.t("settings.instructionsHeading.desc"),
						render: (setting) => this.wireInstructionsHeading(setting),
					},
					{
						name: this.t("settings.defaultGrouping.name"),
						desc: this.t("settings.defaultGrouping.desc"),
						render: (setting) => this.wireGrouping(setting),
					},
					{
						name: this.t("settings.checkedItems.name"),
						desc: this.t("settings.checkedItems.desc"),
						render: (setting) =>
							this.wireCheckedItemDisplay(setting),
					},
					{
						name: this.t("settings.autoCollapseCompleted.name"),
						desc: this.t("settings.autoCollapseCompleted.desc"),
						render: (setting) =>
							this.wireAutoCollapseCompleted(setting),
					},
					{
						name: this.t("settings.shoppingStateFile.name"),
						desc: this.t("settings.shoppingStateFile.desc"),
						render: (setting) =>
							this.wireShoppingStatePath(setting),
					},
					{
						name: this.t("settings.excludeInStock.name"),
						desc: this.t("settings.excludeInStock.desc"),
						render: (setting) =>
							this.wireExcludeInStockFromGrocery(setting),
					},
					{
						name: this.t("settings.unitAliases.name"),
						desc: this.t("settings.unitAliases.desc"),
						render: (setting) => this.wireUnitAliases(setting),
					},
				],
			},
			{
				type: "group",
				heading: this.t("settings.groups.inventory"),
				items: [
					{
						name: this.t("settings.inventoryFolders.name"),
						desc: this.t("settings.inventoryFolders.desc"),
						render: (setting) => this.wireInventoryFolders(setting),
					},
					{
						name: this.t("settings.inventoryTypeProperty.name"),
						desc: this.t("settings.inventoryTypeProperty.desc"),
						render: (setting) => this.wireInventoryTypeProperty(setting),
					},
					{
						name: this.t("settings.inventoryTypeValue.name"),
						desc: this.t("settings.inventoryTypeValue.desc"),
						render: (setting) => this.wireInventoryTypeValue(setting),
					},
					{
						name: this.t("settings.autoOpenInventoryView.name"),
						desc: this.t("settings.autoOpenInventoryView.desc"),
						render: (setting) => this.wireAutoOpenInventoryView(setting),
					},
					{
						name: this.t("settings.inventoryViewStateFile.name"),
						desc: this.t("settings.inventoryViewStateFile.desc"),
						render: (setting) => this.wireInventoryStatePath(setting),
					},
				],
			},
			{
				type: "group",
				heading: this.t("settings.groups.recipeView"),
				items: [
					{
						name: this.t("settings.autoOpenRecipeView.name"),
						desc: this.t("settings.autoOpenRecipeView.desc"),
						render: (setting) => this.wireAutoOpenRecipeView(setting),
					},
					{
						name: this.t("settings.recipeTypeProperty.name"),
						desc: this.t("settings.recipeTypeProperty.desc"),
						render: (setting) => this.wireRecipeTypeProperty(setting),
					},
					{
						name: this.t("settings.recipeTypeValue.name"),
						desc: this.t("settings.recipeTypeValue.desc"),
						render: (setting) => this.wireRecipeTypeValue(setting),
					},
					{
						name: this.t("settings.suppressInlineRecipeImage.name"),
						desc: this.t("settings.suppressInlineRecipeImage.desc"),
						render: (setting) =>
							this.wireSuppressInlineRecipeImage(setting),
					},
					{
						name: this.t("settings.nutritionDisplay.name"),
						desc: this.t("settings.nutritionDisplay.desc"),
						render: (setting) => this.wireNutritionDisplay(setting),
					},
					{
						name: this.t("settings.trackLastMade.name"),
						desc: this.t("settings.trackLastMade.desc"),
						render: (setting) => this.wireTrackLastMade(setting),
					},
					{
						name: this.t("settings.lastMadeProperty.name"),
						desc: this.t("settings.lastMadeProperty.desc"),
						render: (setting) => this.wireLastMadeProperty(setting),
					},
					{
						name: this.t("settings.trackCookedCount.name"),
						desc: this.t("settings.trackCookedCount.desc"),
						render: (setting) => this.wireTrackCookedCount(setting),
					},
				],
			},
			{
				type: "group",
				heading: this.t("settings.groups.recipeImport"),
				items: [
					{
						name: this.t("settings.importFolder.name"),
						desc: this.t("settings.importFolder.desc"),
						render: (setting) => this.wireImportFolder(setting),
					},
					{
						name: this.t("settings.importTemplateNote.name"),
						desc: this.t("settings.importTemplateNote.desc").replace("{tokens}", RECIPE_TEMPLATE_TOKEN_HINT),
						render: (setting) => this.wireImportTemplatePath(setting),
					},
					{
						name: this.t("settings.downloadImportedImages.name"),
						desc: this.t("settings.downloadImportedImages.desc"),
						render: (setting) => this.wireDownloadImportedImages(setting),
					},
					{
						name: this.t("settings.imageSaveLocation.name"),
						desc: this.t("settings.imageSaveLocation.desc"),
						visible: () => this.host.settings.downloadImportedImages,
						render: (setting) => this.wireImportImageFolder(setting),
					},
				],
			},
			{
				type: "group",
				heading: this.t("settings.groups.recipeLibrary"),
				items: [
					{
						name: this.t("settings.myAllergens.name"),
						desc: this.t("settings.myAllergens.desc"),
						render: (setting) => this.wireMyAllergens(setting),
					},
					{
						name: this.t("settings.suggestionDayWindow.name"),
						desc: this.t("settings.suggestionDayWindow.desc"),
						render: (setting) =>
							this.wireSuggestionDayWindow(setting),
					},
					{
						name: this.t("settings.suggestionCount.name"),
						desc: this.t("settings.suggestionCount.desc"),
						render: (setting) => this.wireSuggestionCount(setting),
					},
				],
			},
			{
				type: "group",
				heading: this.t("settings.groups.mealPlanning"),
				items: [
					{
						name: this.t("settings.autoSyncMealPlan.name"),
						desc: this.t("settings.autoSyncMealPlan.desc"),
						render: (setting) => this.wireMealPlanEnabled(setting),
					},
					{
						name: this.t("settings.mealPlanNote.name"),
						desc: this.t("settings.mealPlanNote.desc"),
						render: (setting) => this.wireMealPlanNotePath(setting),
					},
					{
						name: this.t("settings.plannerMealSlots.name"),
						desc: this.t("settings.plannerMealSlots.desc"),
					},
					...MEAL_PLAN_SLOTS.map((slot) => ({
						name: this.t(`settings.mealSlots.${slot.toLowerCase()}`),
						render: (setting: Setting) =>
							this.wireMealPlanSlot(setting, slot),
					})),
					{
						name: this.t("settings.includeWeekendDays.name"),
						desc: this.t("settings.includeWeekendDays.desc"),
						render: (setting) =>
							this.wireMealPlanIncludeWeekend(setting),
					},
					{
						name: this.t("settings.autoFillStatusProperty.name"),
						desc: this.t("settings.autoFillStatusProperty.desc"),
						render: (setting) =>
							this.wireAutoFillStatusProperty(setting),
					},
					{
						name: this.t("settings.autoFillStatusValues.name"),
						desc: this.t("settings.autoFillStatusValues.desc"),
						render: (setting) =>
							this.wireAutoFillStatusValues(setting),
					},
					{
						name: this.t("settings.autoFillMealProperty.name"),
						desc: this.t("settings.autoFillMealProperty.desc"),
						render: (setting) =>
							this.wireAutoFillMealProperty(setting),
					},
					{
						name: this.t("settings.autoFillMealAliases.name"),
						desc: this.t("settings.autoFillMealAliases.desc"),
					},
					...MEAL_PLAN_SLOTS.map((slot) => ({
						name: this.t("settings.mealSlotMatches.name").replace("{slot}", this.t(`settings.mealSlots.${slot.toLowerCase()}`)),
						desc: this.t("settings.mealSlotMatches.desc").replace("{slot}", this.t(`settings.mealSlots.${slot.toLowerCase()}`)).replace("{slotLower}", slot.toLowerCase()),
						render: (setting: Setting) =>
							this.wireAutoFillMealAlias(setting, slot),
					})),
				],
			},
			{
				type: "group",
				heading: this.t("settings.groups.diabeticMode"),
				items: [
					{
						name: this.t("settings.enableDiabeticMode.name"),
						desc: this.t("settings.enableDiabeticMode.desc"),
						render: (setting) => this.wireDiabeticMode(setting),
					},
					{
						name: this.t("settings.highGiDictionary.name"),
						desc: this.t("settings.highGiDictionary.desc"),
						visible: () => this.host.settings.diabeticMode,
						render: (setting) => this.wireGiDictionary(setting),
					},
					{
						name: this.t("settings.resetGiDictionary.name"),
						desc: this.t("settings.resetGiDictionary.desc"),
						visible: () => this.host.settings.diabeticMode,
						render: (setting) => this.wireResetGiDictionary(setting),
					},
				],
			},
			{
				type: "group",
				heading: this.t("settings.groups.categories"),
				items: [
					{
						name: this.t("settings.categorySource.name"),
						desc: this.t("settings.categorySource.desc"),
						render: (setting) => this.wireCategorySource(setting),
					},
					{
						name: this.t("settings.activeShop.name"),
						desc: this.t("settings.activeShop.desc"),
						render: (setting) => this.wireActiveShop(setting),
					},
					{
						name: this.t("settings.aisleLayoutFile.name"),
						desc: this.t("settings.aisleLayoutFile.desc"),
						render: (setting) => this.wireAisleLayoutPath(setting),
					},
					{
						name: this.t("settings.categoryOrder.name"),
						desc: this.t("settings.categoryOrder.desc"),
						render: (setting) => this.wireCategoryOrder(setting),
					},
					{
						name: this.t("settings.categoryOverrides.name"),
						desc: this.t("settings.categoryOverrides.desc"),
						render: (setting) => this.wireCategoryOverrides(setting),
					},
					{
						name: this.t("settings.localCategories.name"),
						desc: this.t("settings.localCategories.desc"),
						render: (setting) => this.wireLocalCategories(setting),
					},
					{
						name: this.t("settings.localCategoryOverrides.name"),
						desc: this.t("settings.localCategoryOverrides.desc"),
						render: (setting) => this.wireLocalOverrides(setting),
					},
					{
						name: this.t("settings.resetCategories.name"),
						desc: this.t("settings.resetCategories.desc"),
						render: (setting) => this.wireResetCategories(setting),
					},
				],
			},
		];
	}

	/** Re-render after structural setting changes. */
	private reloadSettings(): void {
		this.update();
	}
	private wireLanguage(setting: Setting): void {
		setting.addDropdown((dd) =>
			dd
				.addOptions({
					en: "English",
					nl: "Nederlands",
				})
				.setValue(this.host.settings.language)
				.onChange(async (value) => {
					this.host.settings.language =
						value as PantrySettings["language"];
					await this.host.saveSettings();
					this.reloadSettings();
				}),
		);
	}
	private wireRecipeFolders(setting: Setting): void {
		setting.addTextArea((ta) => configureFoldersTextarea(ta, this.host));
	}

	private wireSelectionProperty(setting: Setting): void {
		setting.addText((text) =>
			text
				.setPlaceholder(this.t("options.propertyName"))
				.setValue(this.host.settings.selectionProperty)
				.onChange(async (value) => {
					this.host.settings.selectionProperty =
						value.trim() || "groceryList";
					await this.host.saveSettings();
				}),
		);
	}

	private wireIngredientsHeading(setting: Setting): void {
		setting.addText((text) =>
			text
				.setPlaceholder(this.t("options.ingredients"))
				.setValue(this.host.settings.ingredientsHeading)
				.onChange(async (value) => {
					this.host.settings.ingredientsHeading =
						value.trim() || "Ingredients";
					await this.host.saveSettings();
				}),
		);
	}

	private wireInstructionsHeading(setting: Setting): void {
		setting.addText((text) =>
			text
				.setPlaceholder(this.t("options.instructions"))
				.setValue(this.host.settings.instructionsHeading)
				.onChange(async (value) => {
					this.host.settings.instructionsHeading =
						value.trim() || "Instructions";
					await this.host.saveSettings();
				}),
		);
	}

	private wireGrouping(setting: Setting): void {
		setting.addDropdown((dd) =>
			dd
				.addOptions({
					category: this.t("options.groupCategory"),
					recipe: this.t("options.groupRecipe"),
					none: this.t("options.groupFlat"),
				})
				.setValue(this.host.settings.grouping)
				.onChange(async (value) => {
					this.host.settings.grouping =
						value as PantrySettings["grouping"];
					await this.host.saveSettings();
					this.host.manager.trigger("changed");
				}),
		);
	}

	private wireCheckedItemDisplay(setting: Setting): void {
		setting.addDropdown((dd) =>
			dd
				.addOptions({
					inline: this.t("options.checkedInline"),
					bottom: this.t("options.checkedBottom"),
					hidden: this.t("options.checkedHidden"),
				})
				.setValue(this.host.settings.checkedItemDisplay)
				.onChange(async (value) => {
					this.host.settings.checkedItemDisplay =
						value as PantrySettings["checkedItemDisplay"];
					await this.host.saveSettings();
					this.host.manager.trigger("changed");
				}),
		);
	}

	private wireAutoCollapseCompleted(setting: Setting): void {
		setting.addToggle((toggle) =>
			toggle
				.setValue(this.host.settings.autoCollapseCompleted)
				.onChange(async (value) => {
					this.host.settings.autoCollapseCompleted = value;
					await this.host.saveSettings();
				}),
		);
	}

	private wireShoppingStatePath(setting: Setting): void {
		setting.addText((text) =>
			text
				.setPlaceholder(DEFAULT_SHOPPING_STATE_PATH)
				.setValue(this.host.settings.shoppingStatePath)
				.onChange(async (value) => {
					const next = value.trim() || DEFAULT_SHOPPING_STATE_PATH;
					if (next === this.host.settings.shoppingStatePath) return;
					this.host.settings.shoppingStatePath = next;
					await this.host.saveSettings();
					await this.host.reloadShoppingState();
					await this.host.manager.refresh();
				}),
		);
	}

	private wireInventoryStatePath(setting: Setting): void {
		setting.addText((text) =>
			text
				.setPlaceholder(DEFAULT_INVENTORY_STATE_PATH)
				.setValue(this.host.settings.inventoryStatePath)
				.onChange(async (value) => {
					const next = value.trim() || DEFAULT_INVENTORY_STATE_PATH;
					if (next === this.host.settings.inventoryStatePath) return;
					this.host.settings.inventoryStatePath = next;
					await this.host.saveSettings();
					await this.host.reloadInventoryState();
					await this.host.inventoryManager.refresh();
					this.host.manager.reapplyInventoryFilter();
				}),
		);
	}

	private wireInventoryFolders(setting: Setting): void {
		setting.addTextArea((ta) => {
			ta.setPlaceholder(this.t("options.oneFolderPerLine"));
			ta.setValue(this.host.settings.inventoryFolders.join("\n"));
			ta.onChange(async (value) => {
				this.host.settings.inventoryFolders = value
					.split(/\r?\n/)
					.map((line) => line.trim())
					.filter(Boolean);
				await this.host.saveSettings();
				await this.host.inventoryManager.refresh();
			});
			ta.inputEl.rows = 4;
		});
	}

	private wireInventoryTypeProperty(setting: Setting): void {
		setting.addText((text) =>
			text
				.setPlaceholder(this.t("options.typePlaceholder"))
				.setValue(this.host.settings.inventoryTypeProperty)
				.onChange(async (value) => {
					this.host.settings.inventoryTypeProperty = value.trim() || "type";
					await this.host.saveSettings();
					await this.host.inventoryManager.refresh();
				}),
		);
	}

	private wireInventoryTypeValue(setting: Setting): void {
		setting.addText((text) =>
			text
				.setPlaceholder(this.t("options.inventoryPlaceholder"))
				.setValue(this.host.settings.inventoryTypeValue)
				.onChange(async (value) => {
					this.host.settings.inventoryTypeValue = value.trim() || "inventory";
					await this.host.saveSettings();
					await this.host.inventoryManager.refresh();
				}),
		);
	}

	private wireAutoOpenInventoryView(setting: Setting): void {
		setting.addToggle((toggle) =>
			toggle
				.setValue(this.host.settings.autoOpenInventoryView)
				.onChange(async (value) => {
					this.host.settings.autoOpenInventoryView = value;
					await this.host.saveSettings();
				}),
		);
	}

	private wireUnitAliases(setting: Setting): void {
		setting.addTextArea((ta) => {
			ta.setPlaceholder("Tl: tsp");
			ta.setValue(this.host.settings.unitAliases);
			ta.onChange(async (value) => {
				this.host.settings.unitAliases = value;
				await this.host.saveSettings();
				await this.host.manager.refresh();
			});
			ta.inputEl.rows = 4;
		});
	}

	private wireExcludeInStockFromGrocery(setting: Setting): void {
		setting.addToggle((toggle) =>
			toggle
				.setValue(this.host.settings.excludeInStockFromGrocery)
				.onChange(async (value) => {
					this.host.settings.excludeInStockFromGrocery = value;
					await this.host.saveSettings();
					this.host.manager.reapplyInventoryFilter();
				}),
		);
	}

	private wireAutoOpenRecipeView(setting: Setting): void {
		setting.addToggle((toggle) =>
			toggle
				.setValue(this.host.settings.autoOpenRecipeView)
				.onChange(async (value) => {
					this.host.settings.autoOpenRecipeView = value;
					await this.host.saveSettings();
				}),
		);
	}

	private wireRecipeTypeProperty(setting: Setting): void {
		setting.addText((text) =>
			text
				.setPlaceholder(this.t("options.typePlaceholder"))
				.setValue(this.host.settings.recipeTypeProperty)
				.onChange(async (value) => {
					this.host.settings.recipeTypeProperty =
						value.trim() || "type";
					await this.host.saveSettings();
				}),
		);
	}

	private wireRecipeTypeValue(setting: Setting): void {
		setting.addText((text) =>
			text
				.setPlaceholder(this.t("options.recipePlaceholder"))
				.setValue(this.host.settings.recipeTypeValue)
				.onChange(async (value) => {
					this.host.settings.recipeTypeValue =
						value.trim() || "recipe";
					await this.host.saveSettings();
				}),
		);
	}

	private wireSuppressInlineRecipeImage(setting: Setting): void {
		setting.addToggle((toggle) =>
			toggle
				.setValue(this.host.settings.suppressInlineRecipeImage)
				.onChange(async (value) => {
					this.host.settings.suppressInlineRecipeImage = value;
					await this.host.saveSettings();
				}),
		);
	}

	private wireNutritionDisplay(setting: Setting): void {
		setting.addDropdown((dd) =>
			dd
				.addOptions({
					"per-serving": this.t("options.nutritionPerServing"),
					total: this.t("options.nutritionTotal"),
				})
				.setValue(this.host.settings.nutritionDisplay)
				.onChange(async (value) => {
					this.host.settings.nutritionDisplay =
						value as PantrySettings["nutritionDisplay"];
					await this.host.saveSettings();
				}),
		);
	}

	private wireTrackLastMade(setting: Setting): void {
		setting.addToggle((toggle) =>
			toggle
				.setValue(this.host.settings.trackLastMade)
				.onChange(async (value) => {
					this.host.settings.trackLastMade = value;
					await this.host.saveSettings();
				}),
		);
	}

	private wireLastMadeProperty(setting: Setting): void {
		setting.addText((text) =>
			text
				.setPlaceholder(this.t("options.propertyName"))
				.setValue(this.host.settings.lastMadeProperty)
				.onChange(async (value) => {
					this.host.settings.lastMadeProperty =
						value.trim() || "lastMade";
					await this.host.saveSettings();
				}),
		);
	}

	private wireTrackCookedCount(setting: Setting): void {
		setting.addToggle((toggle) =>
			toggle
				.setValue(this.host.settings.trackCookedCount)
				.onChange(async (value) => {
					this.host.settings.trackCookedCount = value;
					await this.host.saveSettings();
				}),
		);
	}

	private wireImportFolder(setting: Setting): void {
		setting.addText((text) =>
			text
				.setPlaceholder("Recipes")
				.setValue(this.host.settings.importFolder)
				.onChange(async (value) => {
					this.host.settings.importFolder = value.trim();
					await this.host.saveSettings();
				}),
		);
	}

	private wireImportTemplatePath(setting: Setting): void {
		setting.addText((text) =>
			text
				.setPlaceholder("Templates/Pantry recipe.md")
				.setValue(this.host.settings.importTemplatePath)
				.onChange(async (value) => {
					this.host.settings.importTemplatePath = value.trim();
					await this.host.saveSettings();
				}),
		);
	}

	private wireDownloadImportedImages(setting: Setting): void {
		setting.addToggle((toggle) =>
			toggle
				.setValue(this.host.settings.downloadImportedImages)
				.onChange(async (value) => {
					this.host.settings.downloadImportedImages = value;
					await this.host.saveSettings();
					this.reloadSettings();
				}),
		);
	}

	private wireImportImageFolder(setting: Setting): void {
		setting.addText((text) =>
			text
				.setPlaceholder("Attachments/recipe-images")
				.setValue(this.host.settings.downloadImportedImagePath)
				.onChange(async (value) => {
					this.host.settings.downloadImportedImagePath = value.trim();
					await this.host.saveSettings();
				}),
		);
	}

	private wireMyAllergens(setting: Setting): void {
		setting.addText((text) =>
			text
				.setPlaceholder(this.t("options.commaSeparatedList"))
				.setValue(this.host.settings.myAllergens.join(", "))
				.onChange(async (value) => {
					this.host.settings.myAllergens = value
						.split(",")
						.map((s) => s.trim().toLowerCase())
						.filter(Boolean);
					await this.host.saveSettings();
					this.host.manager.trigger("changed");
				}),
		);
	}

	private wireSuggestionDayWindow(setting: Setting): void {
		setting.addText((text) =>
			text
				.setPlaceholder("14")
				.setValue(String(this.host.settings.suggestionDayWindow))
				.onChange(async (value) => {
					const n = Number(value);
					if (Number.isFinite(n) && n >= 0) {
						this.host.settings.suggestionDayWindow = Math.round(n);
						await this.host.saveSettings();
					}
				}),
		);
	}

	private wireSuggestionCount(setting: Setting): void {
		setting.addText((text) =>
			text
				.setPlaceholder("5")
				.setValue(String(this.host.settings.suggestionCount))
				.onChange(async (value) => {
					const n = Number(value);
					if (Number.isFinite(n) && n >= 1) {
						this.host.settings.suggestionCount = Math.round(n);
						await this.host.saveSettings();
					}
				}),
		);
	}

	private wireMealPlanEnabled(setting: Setting): void {
		setting.addToggle((toggle) =>
			toggle
				.setValue(this.host.settings.mealPlanEnabled)
				.onChange(async (value) => {
					this.host.settings.mealPlanEnabled = value;
					await this.host.saveSettings();
					await this.host.manager.refresh();
				}),
		);
	}

	private wireMealPlanNotePath(setting: Setting): void {
		setting.addText((text) =>
			text
				.setPlaceholder("Meal-plan.md")
				.setValue(this.host.settings.mealPlanNotePath)
				.onChange(async (value) => {
					this.host.settings.mealPlanNotePath = value.trim();
					await this.host.saveSettings();
					await this.host.manager.refresh();
				}),
		);
	}

	private wireMealPlanSlot(setting: Setting, slot: string): void {
		setting.addToggle((toggle) => {
			toggle.setValue(
				this.host.settings.mealPlanSlots.some(
					(s) => s.toLowerCase() === slot.toLowerCase(),
				),
			);
			toggle.onChange(async (enabled) => {
				const current = new Set(
					this.host.settings.mealPlanSlots.map((s) =>
						s.toLowerCase(),
					),
				);
				const key = slot.toLowerCase();
				if (enabled) {
					current.add(key);
				} else {
					if (current.size <= 1) {
						new Notice(this.t("options.keepOneMeal"));
						toggle.setValue(true);
						return;
					}
					current.delete(key);
				}
				this.host.settings.mealPlanSlots = normalizeMealPlanSlots(
					[...MEAL_PLAN_SLOTS].filter((s) =>
						current.has(s.toLowerCase()),
					),
				);
				await this.host.saveSettings();
			});
		});
	}

	private wireMealPlanIncludeWeekend(setting: Setting): void {
		setting.addToggle((toggle) =>
			toggle
				.setValue(this.host.settings.mealPlanIncludeWeekend)
				.onChange(async (value) => {
					this.host.settings.mealPlanIncludeWeekend = value;
					await this.host.saveSettings();
				}),
		);
	}

	private wireAutoFillStatusProperty(setting: Setting): void {
		setting.addText((text) =>
			text
				.setPlaceholder(this.t("options.propertyName"))
				.setValue(this.host.settings.autoFillStatusProperty)
				.onChange(async (value) => {
					this.host.settings.autoFillStatusProperty =
						value.trim() || "status";
					await this.host.saveSettings();
				}),
		);
	}

	private wireAutoFillStatusValues(setting: Setting): void {
		setting.addText((text) =>
			text
				.setPlaceholder("1, 2, 3, 4, 5")
				.setValue(
					formatStatusValuesInput(
						this.host.settings.autoFillStatusValues,
					),
				)
				.onChange(async (value) => {
					const parsed = parseStatusValuesInput(value);
					this.host.settings.autoFillStatusValues =
						parsed.length > 0
							? parsed
							: [...DEFAULT_AUTO_FILL_STATUS_VALUES];
					await this.host.saveSettings();
				}),
		);
	}

	private wireAutoFillMealProperty(setting: Setting): void {
		setting.addText((text) =>
			text
				.setPlaceholder(this.t("options.propertyName"))
				.setValue(this.host.settings.autoFillMealProperty)
				.onChange(async (value) => {
					this.host.settings.autoFillMealProperty =
						value.trim() || "meal";
					await this.host.saveSettings();
				}),
		);
	}

	private wireAutoFillMealAlias(setting: Setting, slot: string): void {
		const placeholder =
			slot.toLowerCase() === "snacks"
				? "snack, snacks"
				: slot.toLowerCase();
		setting.addText((text) =>
			text
				.setPlaceholder(placeholder)
				.setValue(this.host.settings.autoFillMealAliases[slot] ?? "")
				.onChange(async (value) => {
					const trimmed = value.trim();
					if (trimmed) {
						this.host.settings.autoFillMealAliases[slot] = trimmed;
					} else {
						delete this.host.settings.autoFillMealAliases[slot];
					}
					await this.host.saveSettings();
				}),
		);
	}

	private wireDiabeticMode(setting: Setting): void {
		setting.addToggle((toggle) =>
			toggle
				.setValue(this.host.settings.diabeticMode)
				.onChange(async (value) => {
					this.host.settings.diabeticMode = value;
					await this.host.saveSettings();
					this.reloadSettings();
				}),
		);
	}

	private wireGiDictionary(setting: Setting): void {
		const errorEl = setting.settingEl.createDiv({
			cls: "pantry-settings-gi-errors",
		});

		setting.addTextArea((ta) => {
			ta.setValue(this.host.settings.giDictionary);
			ta.inputEl.rows = 12;
			ta.inputEl.addClass("pantry-settings-gi-textarea");
			ta.onChange(async (value) => {
				this.host.settings.giDictionary = value;
				await this.host.saveSettings();
				renderErrors(errorEl, validateGiDictionary(value), this.host.settings.language);
			});
		});

		renderErrors(
			errorEl,
			validateGiDictionary(this.host.settings.giDictionary),
			this.host.settings.language,
		);
	}

	private wireResetGiDictionary(setting: Setting): void {
		setting.addButton((btn) =>
			btn.setButtonText(this.t("options.reset")).onClick(async () => {
				this.host.settings.giDictionary = DEFAULT_GI_DICTIONARY;
				await this.host.saveSettings();
				this.reloadSettings();
			}),
		);
	}

	private wireCategorySource(setting: Setting): void {
		setting.addDropdown((dd) =>
			dd
				.addOptions({
					dictionary: this.t("options.categoryDictionary"),
					tag: this.t("options.categoryTags"),
					"tag-then-dictionary": this.t("options.categoryTagsThenDictionary"),
				})
				.setValue(this.host.settings.categorySource)
				.onChange(async (value) => {
					this.host.settings.categorySource =
						value as PantrySettings["categorySource"];
					await this.host.saveSettings();
					this.host.manager.trigger("changed");
				}),
		);
	}

	private wireActiveShop(setting: Setting): void {
		setting.addText((text) => {
			text
				.setPlaceholder(DEFAULT_AISLE_SHOP)
				.setValue(this.host.settings.activeShop);
			const commit = (): void => {
				const next = text.getValue().trim() || DEFAULT_AISLE_SHOP;
				if (next === this.host.settings.activeShop) return;
				void this.host.setActiveShop(next).then(() => this.reloadSettings());
			};
			text.inputEl.addEventListener("blur", commit);
			text.inputEl.addEventListener("keydown", (evt) => {
				if (evt.key !== "Enter") return;
				evt.preventDefault();
				commit();
			});
		});
	}

	private wireAisleLayoutPath(setting: Setting): void {
		setting.addText((text) => {
			text
				.setPlaceholder(DEFAULT_AISLE_LAYOUT_PATH)
				.setValue(this.host.settings.aisleLayoutPath);
			const commit = (): void => {
				const next = text.getValue().trim() || DEFAULT_AISLE_LAYOUT_PATH;
				if (next === this.host.settings.aisleLayoutPath) return;
				this.host.settings.aisleLayoutPath = next;
				void this.host.saveSettings().then(async () => {
					await this.host.reloadAisleLayout();
					this.reloadSettings();
				});
			};
			text.inputEl.addEventListener("blur", commit);
			text.inputEl.addEventListener("keydown", (evt) => {
				if (evt.key !== "Enter") return;
				evt.preventDefault();
				commit();
			});
		});
	}

	private wireCategoryOrder(setting: Setting): void {
		setting.addTextArea((ta) => {
			ta.setPlaceholder(DEFAULT_CATEGORY_ORDER.join("\n"));
			ta.setValue(formatCategoryLines(this.sharedShopCategories()));
			ta.onChange(async (value) => {
				await this.host.setSharedCategoriesFromLines(value);
			});
			ta.inputEl.rows = 6;
		});
	}

	private wireCategoryOverrides(setting: Setting): void {
		setting.addTextArea((ta) => {
			ta.setPlaceholder(this.t("options.matchCategory"));
			ta.setValue(formatOverrideLines(this.sharedShopOverrides()));
			ta.onChange(async (value) => {
				await this.host.setSharedOverrides(parseOverrideLines(value));
			});
			ta.inputEl.rows = 6;
		});
	}

	private wireLocalCategories(setting: Setting): void {
		setting.addTextArea((ta) => {
			ta.setPlaceholder(this.t("options.oneAislePerLine"));
			const local = this.host.settings.aisleLocal.shops[this.host.settings.activeShop];
			ta.setValue(formatCategoryLines(local?.categories ?? []));
			ta.onChange(async (value) => {
				await this.host.setLocalCategoriesFromLines(value);
			});
			ta.inputEl.rows = 4;
		});
	}

	private wireLocalOverrides(setting: Setting): void {
		setting.addTextArea((ta) => {
			ta.setPlaceholder(this.t("options.matchCategory"));
			const local = this.host.settings.aisleLocal.shops[this.host.settings.activeShop];
			ta.setValue(formatOverrideLines(local?.overrides ?? []));
			ta.onChange(async (value) => {
				await this.host.setLocalOverrides(parseOverrideLines(value));
			});
			ta.inputEl.rows = 4;
		});
	}

	private wireResetCategories(setting: Setting): void {
		setting.addButton((btn) =>
			btn.setButtonText(this.t("options.reset")).onClick(async () => {
				await this.host.resetSharedCategories();
				this.reloadSettings();
			}),
		);
	}

	private sharedShopCategories(): { name: string; parent?: string }[] {
		return this.host.settings.aisleLayout.shops[this.host.settings.activeShop]?.categories ?? [];
	}

	private sharedShopOverrides(): CategoryOverride[] {
		return this.host.settings.aisleLayout.shops[this.host.settings.activeShop]?.overrides ?? [];
	}
}

function formatOverrideLines(overrides: readonly CategoryOverride[]): string {
	return overrides.map((override) => `${override.match}: ${override.category}`).join("\n");
}

function parseOverrideLines(value: string): CategoryOverride[] {
	return value
		.split(/\r?\n/)
		.map((line) => line.trim())
		.filter(Boolean)
		.map((line) => {
			const idx = line.indexOf(":");
			if (idx === -1) return null;
			const match = line.slice(0, idx).trim();
			const category = line.slice(idx + 1).trim();
			if (!match || !category) return null;
			return { match, category };
		})
		.filter((override): override is CategoryOverride => override !== null);
}

function renderErrors(
	container: HTMLElement,
	errors: readonly string[],
	language: PantrySettings["language"],
): void {
	container.empty();
	if (errors.length === 0) return;
	container.createDiv({
		cls: "pantry-settings-gi-errors-title",
		text: createTranslator(language)("options.invalidPatternCount").replace("{count}", String(errors.length)),
	});
	const list = container.createEl("ul", {
		cls: "pantry-settings-gi-errors-list",
	});
	for (const err of errors) {
		list.createEl("li", { text: err });
	}
}

function configureFoldersTextarea(
	ta: TextAreaComponent,
	host: SettingsHost,
): void {
	ta.setPlaceholder(createTranslator(host.settings.language)("options.oneFolderPerLine"));
	ta.setValue(host.settings.recipeFolders.join("\n"));
	ta.onChange(async (value) => {
		host.settings.recipeFolders = value
			.split(/\r?\n/)
			.map((line) => line.trim())
			.filter(Boolean);
		await host.saveSettings();
	});
	ta.inputEl.rows = 4;
}
