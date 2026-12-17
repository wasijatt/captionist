
# Captionist

## How to add a new Extraordinary template

1. Place one `.json` file, or an array of template objects, inside `templates/extraordinary/`.
2. Run `npm run templates:sync` (the sync also runs automatically before `npm run dev` and `npm run build`).
3. The generated registry will include valid templates in the **Extraordinary** gallery; invalid files are skipped with a console warning.
