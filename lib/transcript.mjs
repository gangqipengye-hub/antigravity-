import fs from 'node:fs/promises';
import path from 'node:path';

const TOKEN_TYPES = new Set(['PLANNER_RESPONSE', 'CHECKPOINT']);

function finiteNonNeg(value) {
  const number = typeof value === 'string' && value.trim() !== '' ? Number(value) : value;
  if (typeof number !== 'number' || !Number.isFinite(number) || number < 0) return null;
  return number;
}

function tokenRecord(step, fallbackModel) {
  if (!step || !TOKEN_TYPES.has(step.type)) return null;
  const input = finiteNonNeg(step.input_tokens);
  const cache = finiteNonNeg(step.cache_read_tokens);
  const output = finiteNonNeg(step.output_tokens);
  if (input == null && cache == null && output == null) return null;
  const record = {
    type: step.type,
    model: typeof step.model === 'string' && step.model ? step.model : fallbackModel,
    inputTokens: input ?? 0,
    cacheReadTokens: cache ?? 0,
    outputTokens: output ?? 0,
    createdAt: typeof step.created_at === 'string' ? step.created_at : null,
    status: typeof step.status === 'string' ? step.status : null,
  };
  record.totalInputTokens = record.inputTokens + record.cacheReadTokens;
  record.cacheHitRate = record.totalInputTokens > 0 ? record.cacheReadTokens / record.totalInputTokens : 0;
  return record;
}

export function parseTranscriptText(text, { conversationId = null } = {}) {
  const steps = [];
  for (const line of String(text || '').split(/\r?\n/)) {
    if (!line.trim()) continue;
    try {
      const parsed = JSON.parse(line);
      if (parsed && typeof parsed === 'object') steps.push(parsed);
    } catch {
      // Skip malformed lines. Transcripts are append-only and may end mid-write.
    }
  }
  return summarizeSteps(steps, conversationId);
}

export function summarizeSteps(steps, conversationId = null) {
  let lastCheckpoint = -1;
  let model = null;
  let turns = 0;
  const session = { inputTokens: 0, cacheReadTokens: 0, outputTokens: 0 };

  steps.forEach((step, index) => {
    if (step?.type === 'CHECKPOINT') lastCheckpoint = index;
    const record = tokenRecord(step, model);
    if (!record) return;
    session.inputTokens += record.inputTokens;
    session.cacheReadTokens += record.cacheReadTokens;
    session.outputTokens += record.outputTokens;
    if (step.type === 'PLANNER_RESPONSE') {
      turns += 1;
      if (record.model) model = record.model;
    }
  });

  const compacted = lastCheckpoint >= 0;
  let current = null;
  for (let index = steps.length - 1; index >= 0; index -= 1) {
    if (index === lastCheckpoint) {
      current = tokenRecord(steps[index], model);
      break;
    }
    const record = tokenRecord(steps[index], model);
    if (record) {
      current = record;
      break;
    }
  }

  if (!current && compacted) {
    current = {
      type: 'CHECKPOINT',
      model,
      inputTokens: 0,
      cacheReadTokens: 0,
      outputTokens: 0,
      totalInputTokens: 0,
      cacheHitRate: 0,
      createdAt: typeof steps[lastCheckpoint]?.created_at === 'string' ? steps[lastCheckpoint].created_at : null,
      status: steps[lastCheckpoint]?.status || null,
    };
  }

  const empty = {
    available: false,
    conversationId,
    model,
    inputTokens: 0,
    cacheReadTokens: 0,
    outputTokens: 0,
    totalInputTokens: 0,
    cacheHitRate: 0,
    compacted,
    turns,
    session,
    updatedAt: null,
    sourceType: null,
  };

  if (!current) return empty;

  let quotaRemaining = null;
  for (let index = steps.length - 1; index >= 0; index -= 1) {
    const step = steps[index] || {};
    const quota = finiteNonNeg(step.quota_remaining ?? step.remaining_quota ?? step.quotaRemaining);
    if (quota != null) {
      quotaRemaining = quota;
      break;
    }
  }

  return {
    available: true,
    conversationId,
    model: current.model || model,
    quotaRemaining,
    inputTokens: current.inputTokens,
    cacheReadTokens: current.cacheReadTokens,
    outputTokens: current.outputTokens,
    totalInputTokens: current.totalInputTokens,
    cacheHitRate: current.cacheHitRate,
    compacted,
    turns,
    session,
    updatedAt: current.createdAt,
    sourceType: current.type,
  };
}

export async function findLatestTranscript(brainRoots) {
  const roots = Array.isArray(brainRoots) ? brainRoots : [brainRoots];
  let best = null;
  for (const brainRoot of roots) {
    if (!brainRoot) continue;
    let entries = [];
    try {
      entries = await fs.readdir(brainRoot, { withFileTypes: true });
    } catch {
      continue;
    }
    for (const entry of entries) {
      if (!entry.isDirectory()) continue;
      const file = path.join(brainRoot, entry.name, '.system_generated', 'logs', 'transcript.jsonl');
      try {
        const stat = await fs.stat(file);
        if (!best || stat.mtimeMs > best.mtimeMs) {
          best = {
            conversationId: entry.name,
            path: file,
            mtimeMs: stat.mtimeMs,
            brainRoot,
          };
        }
      } catch {
        // Conversation folder without a transcript yet.
      }
    }
  }
  return best;
}

export async function readContextUsage(brainRoots) {
  const latest = await findLatestTranscript(brainRoots);
  if (!latest) {
    return { ...parseTranscriptText('', { conversationId: null }), path: null };
  }
  let text = '';
  try {
    text = await fs.readFile(latest.path, 'utf8');
  } catch {
    return { ...parseTranscriptText('', { conversationId: latest.conversationId }), path: latest.path };
  }
  return {
    ...parseTranscriptText(text, { conversationId: latest.conversationId }),
    path: latest.path,
  };
}

export function emptyUsage() {
  return parseTranscriptText('');
}
