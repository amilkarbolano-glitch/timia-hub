# Flujo de trabajo (git flow simplificado)

```
main     ← estable: lo que está desplegado. Solo recibe merges desde develop (PR).
develop  ← integración: se prueba desplegado (Docker) antes de pasar a main.
feature/<tema>   ← nuevas funcionalidades, salen de develop y vuelven a develop por PR
fix/<tema>       ← correcciones, salen de develop (o de main si es hotfix) y vuelven por PR
```

1. `git checkout develop && git pull`
2. `git checkout -b feature/roles-cliente`
3. commits → `git push -u origin feature/roles-cliente` → PR hacia **develop**
4. Probar develop desplegado (`docker compose up -d --build` en la rama) → PR develop → **main**

Convención de commits: `feat: …`, `fix: …`, `chore: …`, `docs: …`.

## Trabajar desde un fork (Omar)

El fork `omarbtimia/timia-hub` y este repositorio se encuentran en una sola
rama: **`integracion/omar`**. Es el único punto de contacto, y existe para que
las dos partes podamos tocar el mismo código sin que ninguna rama se quede
atrás semanas y luego haya que resolver un conflicto gigante.

```
main                 ← estable
develop              ← integración nuestra
integracion/omar     ← punto de encuentro con el fork; sale de develop y vuelve a develop
```

**Desde el fork**, una sola vez:

```bash
git remote add upstream https://github.com/amilkarbolano-glitch/timia-hub.git
```

Y en cada iteración:

```bash
git fetch upstream
git checkout -B integracion/omar upstream/integracion/omar   # siempre desde lo último
# … cambios …
git push origin integracion/omar          # a tu fork
# y abres PR de tu integracion/omar → nuestro integracion/omar
```

**De nuestro lado**: `integracion/omar` se mantiene al día con `develop` (merge,
no rebase: la rama es compartida y reescribir su historia le rompería el clon al
otro). Cuando una ronda queda cerrada, `integracion/omar` → `develop` → `main`.

Dos reglas que evitan casi todos los líos:

- **Nadie reescribe `integracion/omar`.** Ni rebase, ni `push --force`.
- **Antes de empezar una ronda, `fetch` y partir de lo último.** Un fork que
  lleva días sin sincronizar no es un fork, es otro proyecto.

Si las dos partes tocan el mismo archivo en la misma ronda, el conflicto se
resuelve en el PR hacia `integracion/omar`, nunca en `develop`.
