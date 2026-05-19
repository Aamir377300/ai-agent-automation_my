export type ValidationErrorCategory = 'graph' | 'configuration' | 'branching';
export type ValidationErrorSeverity = 'error' | 'warning';

export interface ValidationError {
  nodeId: string;
  stepName: string;
  category: ValidationErrorCategory;
  severity: ValidationErrorSeverity;
  message: string;
  field?: string;
  autoFix?: {
    description: string;
    action: () => void; // Client-side handler can use descriptive fields
    field: string;
    value: any;
  };
}

export interface ValidationResult {
  isValid: boolean;
  errors: ValidationError[];
  cycleNodes: string[];
  unreachableNodes: string[];
  disconnectedNodes: string[];
}

/**
 * Validates the workflow graph structure and configurations.
 */
export function validateWorkflow(steps: any[], edges: any[]): ValidationResult {
  const errors: ValidationError[] = [];
  const cycleNodes: string[] = [];
  const unreachableNodes: string[] = [];
  const disconnectedNodes: string[] = [];

  if (!steps || steps.length === 0) {
    return {
      isValid: true,
      errors: [],
      cycleNodes: [],
      unreachableNodes: [],
      disconnectedNodes: [],
    };
  }

  // --- Step 1: Configuration Validation (Field validation) ---
  steps.forEach((step) => {
    const { id, name, type } = step;
    const stepName = name || `Untitled Step (${type})`;

    if (!type) {
      errors.push({
        nodeId: id,
        stepName,
        category: 'configuration',
        severity: 'error',
        message: 'Step type is not selected.',
        field: 'type',
      });
      return;
    }

    switch (type) {
      case 'LLM':
        if (!step.prompt || !step.prompt.trim()) {
          errors.push({
            nodeId: id,
            stepName,
            category: 'configuration',
            severity: 'error',
            message: 'LLM Prompt is required.',
            field: 'prompt',
          });
        }
        if (step.useMemory && (step.memoryTopK === undefined || step.memoryTopK === null || step.memoryTopK < 1)) {
          errors.push({
            nodeId: id,
            stepName,
            category: 'configuration',
            severity: 'warning',
            message: 'Memory Top K should be a positive number.',
            field: 'memoryTopK',
          });
        }
        break;

      case 'HTTP':
        if (!step.url || !step.url.trim()) {
          errors.push({
            nodeId: id,
            stepName,
            category: 'configuration',
            severity: 'error',
            message: 'HTTP URL is required.',
            field: 'url',
          });
        } else {
          // Simple URL validation
          try {
            if (!step.url.startsWith('http://') && !step.url.startsWith('https://') && !step.url.startsWith('{{')) {
              errors.push({
                nodeId: id,
                stepName,
                category: 'configuration',
                severity: 'warning',
                message: 'HTTP URL should start with http:// or https:// (unless using template variables).',
                field: 'url',
              });
            }
          } catch (e) {}
        }
        if (!step.method) {
          errors.push({
            nodeId: id,
            stepName,
            category: 'configuration',
            severity: 'error',
            message: 'HTTP Method is required.',
            field: 'method',
          });
        }
        if (step.body && step.body.trim()) {
          try {
            JSON.parse(step.body);
          } catch (e) {
            errors.push({
              nodeId: id,
              stepName,
              category: 'configuration',
              severity: 'warning',
              message: 'HTTP Body contains invalid JSON format.',
              field: 'body',
            });
          }
        }
        break;

      case 'Delay':
        if (step.delay === undefined || step.delay === null || isNaN(step.delay)) {
          errors.push({
            nodeId: id,
            stepName,
            category: 'configuration',
            severity: 'error',
            message: 'Delay duration is required.',
            field: 'delay',
          });
        } else if (step.delay < 0) {
          errors.push({
            nodeId: id,
            stepName,
            category: 'configuration',
            severity: 'error',
            message: 'Delay duration cannot be negative.',
            field: 'delay',
          });
        }
        break;

      case 'Tool':
        if (!step.tool) {
          errors.push({
            nodeId: id,
            stepName,
            category: 'configuration',
            severity: 'error',
            message: 'Tool selection is required.',
            field: 'tool',
          });
        } else if (step.tool === 'email') {
          if (!step.to || !step.to.trim()) {
            errors.push({
              nodeId: id,
              stepName,
              category: 'configuration',
              severity: 'error',
              message: 'Recipient email address (To) is required.',
              field: 'to',
            });
          } else {
            const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
            if (!emailRegex.test(step.to.trim()) && !step.to.includes('{{')) {
              errors.push({
                nodeId: id,
                stepName,
                category: 'configuration',
                severity: 'warning',
                message: 'Recipient email address (To) appears to be invalid.',
                field: 'to',
              });
            }
          }
          if (!step.subject || !step.subject.trim()) {
            errors.push({
              nodeId: id,
              stepName,
              category: 'configuration',
              severity: 'warning',
              message: 'Email subject is empty.',
              field: 'subject',
            });
          }
          if (!step.text || !step.text.trim()) {
            errors.push({
              nodeId: id,
              stepName,
              category: 'configuration',
              severity: 'error',
              message: 'Email text body is required.',
              field: 'text',
            });
          }
        } else if (step.tool === 'file') {
          if (!step.action) {
            errors.push({
              nodeId: id,
              stepName,
              category: 'configuration',
              severity: 'error',
              message: 'File Action is required.',
              field: 'action',
            });
          }
          if (!step.path || !step.path.trim()) {
            errors.push({
              nodeId: id,
              stepName,
              category: 'configuration',
              severity: 'error',
              message: 'File Path is required.',
              field: 'path',
            });
          }
          if ((step.action === 'write' || step.action === 'append') && (!step.content || !step.content.trim())) {
            errors.push({
              nodeId: id,
              stepName,
              category: 'configuration',
              severity: 'error',
              message: `File content is required for '${step.action}' action.`,
              field: 'content',
            });
          }
        } else if (step.tool === 'browser') {
          if (!step.action) {
            errors.push({
              nodeId: id,
              stepName,
              category: 'configuration',
              severity: 'error',
              message: 'Browser Action is required.',
              field: 'action',
            });
          }
          if (!step.url || !step.url.trim()) {
            errors.push({
              nodeId: id,
              stepName,
              category: 'configuration',
              severity: 'error',
              message: 'Browser URL is required.',
              field: 'url',
            });
          }
          if (step.action === 'evaluate' && (!step.code || !step.code.trim())) {
            errors.push({
              nodeId: id,
              stepName,
              category: 'configuration',
              severity: 'error',
              message: 'Browser Evaluation code is required.',
              field: 'code',
            });
          }
        }
        break;

      case 'Document':
        if (!step.documentId) {
          errors.push({
            nodeId: id,
            stepName,
            category: 'configuration',
            severity: 'error',
            message: 'Document selection is required.',
            field: 'documentId',
          });
        }
        if (!step.query || !step.query.trim()) {
          errors.push({
            nodeId: id,
            stepName,
            category: 'configuration',
            severity: 'error',
            message: 'RAG Search query is required.',
            field: 'query',
          });
        }
        if (step.topK === undefined || step.topK === null || step.topK < 1) {
          errors.push({
            nodeId: id,
            stepName,
            category: 'configuration',
            severity: 'warning',
            message: 'Top K chunks should be a positive number.',
            field: 'topK',
          });
        }
        break;

      case 'Condition':
        if (!step.conditionType) {
          errors.push({
            nodeId: id,
            stepName,
            category: 'configuration',
            severity: 'error',
            message: 'Condition Type is required.',
            field: 'conditionType',
          });
        }
        if (!step.operator) {
          errors.push({
            nodeId: id,
            stepName,
            category: 'configuration',
            severity: 'error',
            message: 'Condition Operator is required.',
            field: 'operator',
          });
        }
        if (step.conditionType === 'contains' && (!step.value || !step.value.trim())) {
          errors.push({
            nodeId: id,
            stepName,
            category: 'configuration',
            severity: 'error',
            message: 'Contains value is required.',
            field: 'value',
          });
        }
        break;

      case 'Switch':
        // Configuration fields themselves are very minimal for Switch nodes,
        // mostly validated by branch/edge mapping.
        break;

      default:
        break;
    }
  });

  // --- Step 2: Graph Structure Validation ---
  const stepIds = new Set(steps.map(s => s.id));
  const inDegree: { [id: string]: number } = {};
  const outDegree: { [id: string]: number } = {};
  const adjList: { [id: string]: string[] } = {};

  steps.forEach(s => {
    inDegree[s.id] = 0;
    outDegree[s.id] = 0;
    adjList[s.id] = [];
  });

  edges.forEach((edge) => {
    const { source, target } = edge;
    // Only count edges between existing nodes
    if (stepIds.has(source) && stepIds.has(target)) {
      inDegree[target]++;
      outDegree[source]++;
      adjList[source].push(target);
    }
  });

  // A. Disconnected Node Detection: Degree is 0
  steps.forEach((s) => {
    if (inDegree[s.id] === 0 && outDegree[s.id] === 0) {
      disconnectedNodes.push(s.id);
      errors.push({
        nodeId: s.id,
        stepName: s.name || `Step (${s.type})`,
        category: 'graph',
        severity: 'warning',
        message: 'Disconnected Node: This node is completely isolated and has no connections.',
      });
    }
  });

  // B. Starting Nodes
  const startNodes = steps.filter(s => inDegree[s.id] === 0);

  if (steps.length > 0 && startNodes.length === 0) {
    errors.push({
      nodeId: steps[0].id,
      stepName: steps[0].name || steps[0].type,
      category: 'graph',
      severity: 'error',
      message: 'No valid starting node detected: The workflow contains a cycle with no entry point.',
    });
  } else if (startNodes.length > 1) {
    // Having multiple start nodes is allowed in complex graphs, but worth a warning
    const startNodeNames = startNodes.map(s => s.name || s.type).join(', ');
    startNodes.forEach(node => {
      errors.push({
        nodeId: node.id,
        stepName: node.name || node.type,
        category: 'graph',
        severity: 'warning',
        message: `Multiple workflow entry points: This node is one of multiple start nodes (${startNodeNames}).`,
      });
    });
  }

  // C. Unreachable Nodes: Traverse from all start nodes
  const visited = new Set<string>();
  const queue: string[] = startNodes.map(s => s.id);

  while (queue.length > 0) {
    const curr = queue.shift()!;
    if (!visited.has(curr)) {
      visited.add(curr);
      const neighbors = adjList[curr] || [];
      neighbors.forEach(n => {
        if (!visited.has(n)) {
          queue.push(n);
        }
      });
    }
  }

  steps.forEach((s) => {
    if (!visited.has(s.id) && !disconnectedNodes.includes(s.id)) {
      unreachableNodes.push(s.id);
      errors.push({
        nodeId: s.id,
        stepName: s.name || `Step (${s.type})`,
        category: 'graph',
        severity: 'error',
        message: 'Unreachable Node: There is no pathway from the starting node to this node.',
      });
    }
  });

  // D. Infinite Loops / Cycle Detection using DFS
  const tempMark = new Set<string>();
  const permMark = new Set<string>();

  function visit(nodeId: string) {
    if (permMark.has(nodeId)) return;
    if (tempMark.has(nodeId)) {
      // Cycle detected!
      if (!cycleNodes.includes(nodeId)) {
        cycleNodes.push(nodeId);
      }
      return;
    }

    tempMark.add(nodeId);
    const neighbors = adjList[nodeId] || [];
    for (const nextNode of neighbors) {
      visit(nextNode);
    }
    tempMark.delete(nodeId);
    permMark.add(nodeId);
  }

  steps.forEach((s) => {
    if (!permMark.has(s.id)) {
      visit(s.id);
    }
  });

  cycleNodes.forEach((nodeId) => {
    const s = steps.find(step => step.id === nodeId);
    if (s) {
      errors.push({
        nodeId: s.id,
        stepName: s.name || s.type,
        category: 'graph',
        severity: 'error',
        message: 'Infinite loop/cycle detected involving this node.',
      });
    }
  });

  // --- Step 3: Branching / Target Validations (Condition and Switch specifics) ---
  steps.forEach((step) => {
    const { id, name, type } = step;
    const stepName = name || `Untitled Step (${type})`;

    if (type === 'Condition') {
      const trueEdge = edges.find((e) => e.source === id && e.condition === 'true');
      const falseEdge = edges.find((e) => e.source === id && e.condition === 'false');

      if (!trueEdge) {
        errors.push({
          nodeId: id,
          stepName,
          category: 'branching',
          severity: 'error',
          message: "Condition node is missing a 'True' branching edge.",
          field: 'trueTarget',
        });
      }
      if (!falseEdge) {
        errors.push({
          nodeId: id,
          stepName,
          category: 'branching',
          severity: 'error',
          message: "Condition node is missing a 'False' branching edge.",
          field: 'falseTarget',
        });
      }
    }

    if (type === 'Switch') {
      const outgoing = edges.filter((e) => e.source === id);

      if (outgoing.length === 0) {
        errors.push({
          nodeId: id,
          stepName,
          category: 'branching',
          severity: 'error',
          message: 'Switch node must have at least one outgoing case branch.',
        });
      } else {
        const cases = outgoing.filter((e) => e.caseValue !== undefined && e.caseValue !== null && e.caseValue !== '');
        const defaultBranches = outgoing.filter((e) => !e.caseValue);

        if (defaultBranches.length > 1) {
          errors.push({
            nodeId: id,
            stepName,
            category: 'branching',
            severity: 'warning',
            message: 'Switch node has multiple default/fallback branches. Only the first one will execute.',
          });
        }

        const caseValues = cases.map(c => c.caseValue.trim());
        const duplicates = caseValues.filter((item, index) => caseValues.indexOf(item) !== index);

        if (duplicates.length > 0) {
          errors.push({
            nodeId: id,
            stepName,
            category: 'branching',
            severity: 'error',
            message: `Switch node contains duplicate case value mapping: "${duplicates[0]}". Each case must be unique.`,
          });
        }
      }
    }
  });

  // Calculate overall validity
  // If there are errors with severity = 'error', then isValid = false
  const hasErrors = errors.some(e => e.severity === 'error');

  return {
    isValid: !hasErrors,
    errors,
    cycleNodes,
    unreachableNodes,
    disconnectedNodes,
  };
}
