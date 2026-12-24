import en from "./locales/en.json";
import nl from "./locales/nl.json";

export type Language = "en" | "nl";

const translations = { en, nl };

export function createTranslator(language: Language) {
	const dictionary = translations[language];

	return (key: string): string => {
		const value = key
			.split(".")
			.reduce<unknown>((current, part) => {
				if (
					current !== null &&
					typeof current === "object" &&
					part in current
				) {
					return (current as Record<string, unknown>)[part];
				}

				return undefined;
			}, dictionary);

		return typeof value === "string" ? value : key;
	};
}