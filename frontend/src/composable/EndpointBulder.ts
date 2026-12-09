import {
  GetDependencyManifest,
  GetProjectUsedDependencies,
} from "#/bindings/lazy-backend/services/dependencyservice";
import { Dialog, Notify } from "quasar";
import { DependencyMethods } from "..";
import { normalizeDataType } from "~/utils/dataTypes";
import { normalizePayloadDataSource } from "~/utils/payloadSources";
import {
  type ConditionExpression,
  type ConditionExpressionPart,
  type ConditionGate,
  type DatabaseOperations,
  type EndPointList,
  type HTTPMethods,
  type OperationBlock,
  type OperationBlockData,
  type Payload,
  type Routes,
  useAppContextStore,
} from "../store/appContext";

const appContext = useAppContextStore();

export type NormalizedOperationBlock = Omit<OperationBlock, "condition"> & {
  condition: Omit<ConditionGate, "disableCondition"> | null;
};

export type NormalizedRoute = Omit<Routes, "data" | "method"> & {
  method: HTTPMethods;
  data: {
    payload: Payload[];
    operations: NormalizedOperationBlock[];
  };
};

function normalizeConditionPart(
  part: ConditionExpressionPart | null,
): ConditionExpressionPart | null {
  if (!part) {
    return null;
  }
  return {
    ...part,
    value: Array.isArray(part.value) ? [...part.value] : part.value,
    ...(part.valueType
      ? { valueType: normalizeDataType(part.valueType) as ConditionExpressionPart["valueType"] }
      : {}),
  };
}

function normalizeCondition(
  condition: ConditionExpression,
): ConditionExpression {
  return {
    ...condition,
    left: normalizeConditionPart(condition.left),
    right: normalizeConditionPart(condition.right),
  };
}

function normalizeDatabaseOperation(
  operation: DatabaseOperations,
): DatabaseOperations {
  const query = operation.query;
  return {
    ...operation,
    query: {
      ...query,
      tables: query.tables.map((table) => ({
        ...table,
        ...(table.join
          ? {
              join: {
                ...table.join,
                conditions: table.join.conditions.map((condition) => ({
                  ...condition,
                  right: { ...condition.right },
                })),
              },
            }
          : {}),
      })),
      columns: query.columns.map((column) => ({
        ...column,
        ...(column.attributes
          ? {
              attributes: column.attributes.map((attribute) => ({
                ...attribute,
                values: attribute.values.map((value) => ({ ...value })),
              })),
            }
          : {}),
      })),
      ...(query.values
        ? { values: query.values.map((value) => ({ ...value })) }
        : {}),
      where: query.where.map((condition) => ({
        ...condition,
        column: { ...condition.column },
        value: {
          ...condition.value,
          column: { ...condition.value.column },
        },
      })),
    },
  };
}

function normalizeOperationData(data: OperationBlockData): OperationBlockData {
  switch (data.type) {
    case "database":
      return {
        type: "database",
        databaseBlock: normalizeDatabaseOperation(data.databaseBlock),
      };
    case "dependency":
      return {
        type: "dependency",
        dependenceBlock: {
          ...data.dependenceBlock,
          params: data.dependenceBlock.params.map((param) => ({
            ...param,
            value: {
              ...param.value,
              type: normalizeDataType(param.value.type),
            },
          })),
        },
      };
    case "apiResponse":
      return {
        type: "apiResponse",
        apiResponse: {
          ...data.apiResponse,
          userMessage: {
            ...data.apiResponse.userMessage,
            dataType: normalizeDataType(data.apiResponse.userMessage.dataType),
          },
        },
      };
  }
}

function normalizeOperationBlock(block: OperationBlock): NormalizedOperationBlock {
  const condition =
    block.condition && block.condition.disableCondition === false
      ? {
          type: block.condition.type,
          data: block.condition.data.map(normalizeCondition),
        }
      : null;

  return {
    condition,
    data: block.data.map(normalizeOperationData),
  };
}

/**
 * Normalizes one editor route for compiler input.
 */
export function normalizeEndpointForCompilation(
  endpoint: Routes,
): NormalizedRoute {
  const pathSegments = endpoint.path
    .split("/")
    .map((part) => part.trim())
    .filter(Boolean);
  if (pathSegments.length === 0) {
    throw new Error(
      `Cannot normalize endpoint "${endpoint.name}": path is empty`,
    );
  }

  return {
    method: endpoint.method.toUpperCase() as HTTPMethods,
    path: `/${pathSegments.join("/")}`,
    name: endpoint.name,
    data: {
      payload: (endpoint.data?.payload ?? []).map((payload) => ({
        ...payload,
        dataSource: normalizePayloadDataSource(payload.dataSource) as Payload["dataSource"],
        dataType: normalizeDataType(payload.dataType),
      })),
      operations: (endpoint.data?.operations ?? []).map(
        normalizeOperationBlock,
      ),
    },
  };
}

/**
 * Flattens the editor's endpoint tree into compiler-ready routes, excluding
 * group/UI state and normalizing legacy type names.
 */
export function normalizeEndpointsForCompilation(
  endpointTree: EndPointList[],
): NormalizedRoute[] {
  const routes: NormalizedRoute[] = [];

  const visit = (group: EndPointList) => {
    for (const child of group.children) {
      if ("children" in child) {
        visit(child);
        continue;
      }
      routes.push(normalizeEndpointForCompilation(child));
    }
  };

  endpointTree.forEach(visit);
  return routes;
}

export async function getDependencyAllExports() {
  const exports: DependencyMethods[] = [];
  try {
    const dependencies = await GetProjectUsedDependencies(
      appContext.currentProject!,
    );
    for (const d of dependencies) {
      const m = await GetDependencyManifest(d.location);
      m.modules.forEach((v) => {
        exports.push({
          data: v.exports,
          source: m.location || "",
        });
      });
    }
  } catch (error) {}
  return exports;
}

export function useEndPointContext(route?: Routes) {
  function updateLimitPayload(v: boolean) {
    if (route == undefined) {
      return null;
    }
    if (v) {
      route.data?.payload.push({
        dataType: "integer",
        fieldName: "start_at",
        dataSource: "query",
        required: true,
      });
    } else {
      const index = route.data?.payload.findIndex(
        (v) => v.fieldName == "start_at",
      );
      if (index != undefined && index != -1) {
        route?.data?.payload.splice(index, 1);
      }
    }
  }
  function getEndPointOperations(index: number) {
    if (route == undefined) {
      return null;
    }
    return route.data?.operations || [];
  }

  const getIndPointOperation = (index: number, blockIndex: number) =>
    route?.data?.operations[index].data[blockIndex];

  const addTable = (table: string, index: number, blockIndex: number) => {
    const opt = getIndPointOperation(index, blockIndex);
    if (opt?.type != "database") {
      return;
    }
    if (opt?.databaseBlock == null) {
      return;
    }
    if (opt.databaseBlock.query.tables == undefined) {
      opt.databaseBlock.query.tables = [];
    }
    opt.databaseBlock.query.tables.push({
      table: table,
    });

    const length = opt.databaseBlock.query.tables.length;
    if (length > 1) {
      const currentEntry = opt.databaseBlock.query.tables[length - 1];
      const previousEntry = opt.databaseBlock.query.tables[length - 2];

      if (currentEntry.join == undefined) {
        currentEntry.join = {
          conditions: [],
          joinType: "INNER",
        };
      }
    }
    appContext.saveApi();
  };
  const getPayload = () => {
    return route?.data?.payload;
  };

  const getTableJoin = ({
    optIndex,
    tableIndex,
    blockIndex,
  }: {
    optIndex: number;
    blockIndex: number;
    tableIndex: number;
  }) => {
    const block = route?.data?.operations[optIndex].data[blockIndex];
    if (block?.type == "database") {
      return block.databaseBlock?.query.tables[tableIndex].join;
    }
  };



function deleteOperationByIndex(blockIndex: number, operationIndex: number) {
  const ops = route?.data?.operations[blockIndex]?.data;
  if (!ops) return;

  // Remove immediately and keep a reference for undo.
  const [removed] = ops.splice(operationIndex, 1);

  Notify.create({
    position:'bottom-right',
    message: "Operation deleted",
    color: "grey-10",
    timeout: 5000,
    actions: [
      {
        label: "Undo",
        color: "yellow",
        handler: () => {
          // Re-insert at the original position to preserve ordering.
          ops.splice(operationIndex, 0, removed);
        },
      },
    ],
  });
}
function deleteBlockByIndex(blockIndex: number) {
  const ops = route?.data?.operations;
  if (!ops || blockIndex < 0 || blockIndex >= ops.length) return;

  const [removed] = ops.splice(blockIndex, 1);

  Notify.create({
    message: "Block deleted",
    color: "grey-9",
    timeout: 5000,
    actions: [{
      label: "Undo",
      color: "yellow",
      handler: () => ops.splice(blockIndex, 0, removed),
    }],
  });
}
  function getEndPointOperationB4Position(operationIndex: number) {
    const index = operationIndex;
    if (route == undefined || index < 0) {
      return [];
    }
    const transformData = (op: OperationBlockData) => {
      if (op.type == "database") {
        return {
          operationIndex: index,
          type: "database",
          name: op.databaseBlock.name,
        };
      } else if (op.type == "dependency") {
        return {
          type: "dependency",
          operationIndex: index,
          name: op.dependenceBlock.name,
        };
      }
    };
    const currentEndPoint = route.data?.operations[index];
    const conditionDisabled = currentEndPoint?.condition?.disableCondition;
    if (!conditionDisabled) {
      const mappedData = route.data?.operations
        .slice(0, index)
        .filter((v) => v.condition?.disableCondition !== false)
        .map((op, i) => {
          return op.data.map(transformData).filter((v) => v != undefined);
        });
      return mappedData?.flat() || [];
    }
    return (
      currentEndPoint?.data.map(transformData).filter((v) => v != undefined) ||
      []
    );
  }
  
  return {
    route,
    getDependencyAllExports,
    getEndPointOperations,
    updateLimitPayload,
    getEndPointOperationB4Position,
    addTable,
    getIndPointOperation,
    deleteOperationByIndex,
    deleteBlockByIndex,
    getPayload,
    getTableJoin,
  };
}

export type EndPointInstance = ReturnType<typeof useEndPointContext>;
