export interface ResolvedApplyEndpoint {
  url: string
  instanceLevel: boolean
}

export type ApplyVersion = 'R4' | 'R5'

function getPlanDefinitionIdSegment(endpointUrl: string) {
  const parsedUrl = new URL(endpointUrl)
  const segments = parsedUrl.pathname.split('/')
  const resourceTypeIndex = segments.lastIndexOf('PlanDefinition')
  if (resourceTypeIndex < 0) return undefined

  const idIndex = resourceTypeIndex + 1
  let idSegment: string
  try {
    idSegment = decodeURIComponent(segments[idIndex] ?? '')
  } catch {
    throw new Error('CPG Engine Endpoint has an invalid PlanDefinition ID.')
  }

  if (idSegment !== '{id}') {
    if (endpointUrl.includes('{id}')) {
      throw new Error(
        'Use {id} as a path segment between PlanDefinition and the $apply operation.'
      )
    }
    return undefined
  }

  const operationSegment = segments[idIndex + 1]
  if (
    idIndex + 1 !== segments.length - 1 ||
    !operationSegment?.startsWith('$')
  ) {
    throw new Error(
      'CPG Engine Endpoint must place {id} between PlanDefinition and the $apply operation.'
    )
  }

  return { parsedUrl, segments, idIndex }
}

export function isInstanceLevelApplyEndpoint(
  endpointUrl: string | undefined
): boolean {
  if (!endpointUrl) return false
  try {
    return getPlanDefinitionIdSegment(endpointUrl) != null
  } catch {
    return false
  }
}

export function resolveApplyEndpoint(
  endpointUrl: string,
  planDefinitionId: string | undefined,
  applyVersion?: ApplyVersion
): ResolvedApplyEndpoint {
  if (
    applyVersion !== undefined &&
    applyVersion !== 'R4' &&
    applyVersion !== 'R5'
  ) {
    throw new Error('Apply version must be R4 or R5.')
  }
  const template = getPlanDefinitionIdSegment(endpointUrl)
  if (!template) return { url: endpointUrl, instanceLevel: false }
  if (!planDefinitionId) {
    throw new Error(
      'The selected PlanDefinition has no ID for the instance-level $apply operation.'
    )
  }

  template.segments[template.idIndex] = encodeURIComponent(planDefinitionId)
  if (applyVersion !== undefined) {
    const operationIndex = template.idIndex + 1
    if (['$apply', '$r5.apply'].includes(template.segments[operationIndex])) {
      template.segments[operationIndex] =
        applyVersion === 'R4' ? '$apply' : '$r5.apply'
    }
  }
  template.parsedUrl.pathname = template.segments.join('/')
  return { url: template.parsedUrl.toString(), instanceLevel: true }
}
