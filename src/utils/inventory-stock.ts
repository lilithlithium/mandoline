import { normaliseName } from "../parser/ingredient";
import { resolveUnit } from "../parser/units";
import { GroceryItem, InventoryItem } from "../types";

type StockAmount = {
	family: string;
	unit: string;
	amount: number;
};

/** Whether an inventory item currently has any of it on hand. */
export function isInventoryInStock(item: InventoryItem): boolean {
	return (item.quantity || 0) > 0;
}

/** Build summed, convertible stock amounts for each normalised ingredient name. */
function buildStockAmounts(
	items: readonly InventoryItem[],
	unitAliases: string,
): Map<string, StockAmount[]> {
	const stock = new Map<string, StockAmount[]>();

	for (const item of items) {
		if (!isInventoryInStock(item)) continue;

		const name = normaliseName(item.name);
		const resolved = resolveUnit(item.unit, unitAliases);

		if (!name || !resolved) continue;
		if (
			resolved.family !== "weight" &&
			resolved.family !== "volume" &&
			resolved.family !== "discrete"
		) {
			continue;
		}
		const amounts = stock.get(name) ?? [];
		const existing = amounts.find(
			(entry) =>
				entry.family === resolved.family &&
				(resolved.family !== "discrete" || entry.unit === resolved.unit),
		);

		const amount =
			resolved.family === "discrete"
				? item.quantity
				: item.quantity * resolved.perOne;
		if (existing) {
			existing.amount += amount;
		} else {
			amounts.push({
				family: resolved.family,
				unit: resolved.unit,
				amount,
			});
		}

		stock.set(name, amounts);
	}

	return stock;
}

/** Apply available inventory to grocery quantities. */
export function excludeInStockFromGrocery(
	items: GroceryItem[],
	inventoryItems: InventoryItem[],
	unitAliases = "",
): GroceryItem[] {
	const stock = buildStockAmounts(inventoryItems, unitAliases);

	return items.flatMap((item) => {
		// Only deduct stock from items originating exclusively from recipes.
		if (
			item.sources.length === 0 ||
			item.sources.some((source) => source.type !== "recipe")
		) {
			return [item];
		}
		const name = normaliseName(item.name);
		const available = stock.get(name);

		if (!available?.length) {
			return [item];
		}

		// Preserve the existing name-only exclusion for unknown quantities.
		if (item.quantity === null) {
			return [];
		}

		const groceryUnit =
			resolveUnit(item.unit, unitAliases) ??
			(() => {
				const discreteStock = available.find(
					(entry) => entry.family === "discrete",
				);
				return discreteStock
					? resolveUnit(discreteStock.unit, unitAliases)
					: null;
			})();

		if (!groceryUnit) return [item];

		const matchingStock = available.find(
			(entry) =>
				entry.family === groceryUnit.family &&
				(groceryUnit.family !== "discrete" || entry.unit === groceryUnit.unit),
		);

		if (!matchingStock) return [item];

		const required =
			groceryUnit.family === "discrete"
				? item.quantity
				: item.quantity * groceryUnit.perOne;

		const consumed = Math.min(required, matchingStock.amount);
		matchingStock.amount -= consumed;
		const remaining = required - consumed;

		if (remaining <= 0) return [];

		return [{
			...item,
			quantity:
				groceryUnit.family === "discrete"
					? remaining
					: remaining / groceryUnit.perOne,
		}];
	});
}
