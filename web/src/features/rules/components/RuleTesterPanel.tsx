import { ChevronDown, ChevronUp, Play } from 'lucide-react';
import { useState } from 'react';
import type { RuleItem } from '@/common/api/types';
import { Badge, Button, Input, Label, Textarea } from '@/common/components';
import { itemTypeLabels } from '@/features/inbox/labels';
import { evaluateRules } from '../engine';
import type { RuleSimulationResult } from '../engine';

export function RuleTesterPanel({ rules }: { rules: RuleItem[] }) {
  const [expanded, setExpanded] = useState(false);
  const [rawContent, setRawContent] = useState('');
  const [url, setUrl] = useState('');
  const [result, setResult] = useState<RuleSimulationResult | null>(null);

  if (rules.length === 0) return null;

  function handleEvaluate() {
    setResult(evaluateRules(rules, rawContent, url.trim() || null));
  }

  const canRun = rawContent.trim().length > 0 || url.trim().length > 0;

  return (
    <section
      aria-labelledby="rule-tester-heading"
      className="rounded-lg border border-border-subtle bg-surface"
    >
      <button
        type="button"
        onClick={() => setExpanded((prev) => !prev)}
        aria-expanded={expanded}
        aria-controls="rule-tester-body"
        className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left transition-colors hover:bg-hover/40 cursor-pointer"
      >
        <div>
          <h2 id="rule-tester-heading" className="text-sm font-semibold text-text-primary">
            Probar contra tus reglas activas
          </h2>
          <p className="text-xs text-text-secondary">
            Simula localmente el orden de prioridad y fusión del servidor sin guardar ítems.
          </p>
        </div>
        {expanded ? (
          <ChevronUp className="h-4 w-4 shrink-0 text-text-muted" aria-hidden="true" />
        ) : (
          <ChevronDown className="h-4 w-4 shrink-0 text-text-muted" aria-hidden="true" />
        )}
      </button>

      {expanded && (
        <div id="rule-tester-body" className="space-y-4 border-t border-border-subtle p-4">
          <div className="grid gap-4 md:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="tester-raw-content">Texto de prueba</Label>
              <Textarea
                id="tester-raw-content"
                rows={2}
                placeholder="Ejemplo: Pagar factura de internet"
                value={rawContent}
                onChange={(event) => setRawContent(event.target.value)}
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="tester-url">URL de prueba (opcional)</Label>
              <Input
                id="tester-url"
                type="url"
                placeholder="https://docs.github.com/es"
                className="font-mono text-xs"
                value={url}
                onChange={(event) => setUrl(event.target.value)}
              />
              <p className="text-xs text-text-muted">
                Las reglas por dominio evalúan este campo (en la captura el servidor también extrae links del texto).
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <Button variant="secondary" size="sm" disabled={!canRun} onClick={handleEvaluate}>
              <Play className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>Evaluar</span>
            </Button>
            {result && (
              <Button
                variant="ghost"
                size="sm"
                onClick={() => {
                  setRawContent('');
                  setUrl('');
                  setResult(null);
                }}
              >
                Limpiar
              </Button>
            )}
          </div>

          {result && (
            <div className="space-y-3 rounded-md border border-border-subtle bg-canvas p-3.5 text-sm">
              {result.matchedRules.length === 0 ? (
                <p className="text-text-secondary">
                  Ninguna regla activa coincide con esta entrada.
                </p>
              ) : (
                <>
                  <dl className="grid gap-3 sm:grid-cols-3">
                    <div className="space-y-1">
                      <dt className="text-xs text-text-muted">Tipo resultante</dt>
                      <dd className="text-text-primary">
                        {result.overrideType ? (
                          <div className="space-y-0.5">
                            <span className="font-medium">
                              {itemTypeLabels[result.overrideType]}
                            </span>
                            {result.overrideTypeRuleName && (
                              <p className="text-xs text-text-muted">
                                por {result.overrideTypeRuleName}
                              </p>
                            )}
                          </div>
                        ) : (
                          <span className="text-xs text-text-muted">Sin cambio</span>
                        )}
                      </dd>
                    </div>

                    <div className="space-y-1">
                      <dt className="text-xs text-text-muted">Lista resultante</dt>
                      <dd className="text-text-primary">
                        {result.assignListName ? (
                          <div className="space-y-0.5">
                            <span className="font-medium">{result.assignListName}</span>
                            {result.assignListRuleName && (
                              <p className="text-xs text-text-muted">
                                por {result.assignListRuleName}
                              </p>
                            )}
                          </div>
                        ) : (
                          <span className="text-xs text-text-muted">Sin asignar</span>
                        )}
                      </dd>
                    </div>

                    <div className="space-y-1">
                      <dt className="text-xs text-text-muted">Etiquetas acumuladas</dt>
                      <dd className="flex flex-wrap gap-1.5">
                        {result.tags.length > 0 ? (
                          result.tags.map((tag) => (
                            <Badge key={tag} tone="neutral">
                              {tag}
                            </Badge>
                          ))
                        ) : (
                          <span className="text-xs text-text-muted">Ninguna</span>
                        )}
                      </dd>
                    </div>
                  </dl>

                  <div className="border-t border-border-subtle pt-2.5 text-xs text-text-secondary">
                    <span className="text-text-muted">Coincidencias en orden: </span>
                    {result.matchedRules
                      .map((matched) => `${matched.name} (${matched.priority})`)
                      .join(', ')}
                  </div>
                </>
              )}
            </div>
          )}
        </div>
      )}
    </section>
  );
}