function hasResourceType(resource: unknown, resourceType: string): boolean {
  return (
    typeof resource === 'object' &&
    resource !== null &&
    'resourceType' in resource &&
    resource.resourceType === resourceType
  )
}

function isBundle(resource: unknown): resource is fhir4.Bundle {
  return hasResourceType(resource, 'Bundle')
}

function isParameters(resource: unknown): resource is fhir4.Parameters {
  return hasResourceType(resource, 'Parameters')
}

function isCarePlan(resource: unknown): resource is fhir4.CarePlan {
  return hasResourceType(resource, 'CarePlan')
}

function isRequestGroup(
  resource: fhir4.FhirResource
): resource is fhir4.RequestGroup {
  return resource.resourceType === 'RequestGroup'
}

function normalizeContainedReference(
  reference: fhir4.Reference | undefined,
  contained: fhir4.FhirResource[]
): fhir4.Reference | undefined {
  const value = reference?.reference
  if (!value?.startsWith('#')) return reference

  const referencedResource = contained.find(
    (resource) => resource.id === value.slice(1)
  )
  if (!referencedResource?.id) return reference

  return {
    ...reference,
    reference: `${referencedResource.resourceType}/${referencedResource.id}`,
  }
}

function normalizeRequestGroupAction(
  action: fhir4.RequestGroupAction,
  contained: fhir4.FhirResource[]
): fhir4.RequestGroupAction {
  return {
    ...action,
    resource: normalizeContainedReference(action.resource, contained),
    action: action.action?.map((child) =>
      normalizeRequestGroupAction(child, contained)
    ),
  }
}

function normalizeContainedResource(
  resource: fhir4.FhirResource,
  contained: fhir4.FhirResource[]
): fhir4.FhirResource {
  if (!isRequestGroup(resource) || !resource.action) return resource
  return {
    ...resource,
    action: resource.action.map((action) =>
      normalizeRequestGroupAction(action, contained)
    ),
  }
}

function activityLabel(
  activity: fhir4.CarePlanActivity,
  index: number
): string {
  return (
    activity.detail?.description ??
    activity.detail?.code?.text ??
    activity.detail?.code?.coding?.find((coding) => coding.display)?.display ??
    activity.detail?.kind ??
    activity.reference?.display ??
    activity.reference?.reference ??
    `Activity ${index + 1}`
  )
}

function carePlanToBundle(
  carePlan: fhir4.CarePlan,
  planDefinition: fhir4.PlanDefinition
): fhir4.Bundle {
  const contained = carePlan.contained ?? []
  const canonical = planDefinition.url?.split('|')[0]
  const hasMatchingRequestGroup =
    canonical != null &&
    contained.some(
      (resource) =>
        isRequestGroup(resource) &&
        resource.instantiatesCanonical?.some(
          (value) => value.split('|')[0] === canonical
        )
    )
  const syntheticRequestGroup: fhir4.RequestGroup | undefined =
    !hasMatchingRequestGroup && carePlan.activity?.length
      ? {
          resourceType: 'RequestGroup',
          id: 'cpg-review-apply-result',
          status: carePlan.status,
          intent: carePlan.intent,
          subject: carePlan.subject,
          instantiatesCanonical: canonical ? [canonical] : undefined,
          action: carePlan.activity.map((activity, index) => ({
            id: `activity-${index + 1}`,
            title: activityLabel(activity, index),
            description: activity.detail
              ? [
                  activity.detail.description,
                  `Status: ${activity.detail.status}`,
                  activity.detail.statusReason?.text,
                ]
                  .filter(Boolean)
                  .join('\n')
              : undefined,
            resource: normalizeContainedReference(
              activity.reference,
              contained
            ),
          })),
        }
      : undefined

  return {
    resourceType: 'Bundle',
    type: 'collection',
    entry: [
      ...contained.map((resource) => ({
        resource: normalizeContainedResource(resource, contained),
      })),
      ...(syntheticRequestGroup ? [{ resource: syntheticRequestGroup }] : []),
      { resource: carePlan },
    ],
  }
}

export function normalizeApplyResponse(
  response: unknown,
  planDefinition: fhir4.PlanDefinition
): fhir4.Bundle {
  let result: unknown = response
  if (isParameters(response)) {
    result = response.parameter?.find(
      (parameter) =>
        isBundle(parameter.resource) || isCarePlan(parameter.resource)
    )?.resource
  }

  if (isBundle(result)) return result
  if (isCarePlan(result)) return carePlanToBundle(result, planDefinition)
  throw new Error(
    'Response does not contain a supported FHIR Bundle or CarePlan.'
  )
}

export function getApplyOutcomeIssues(
  bundle: fhir4.Bundle
): fhir4.OperationOutcomeIssue[] {
  const issues: fhir4.OperationOutcomeIssue[] = []
  const visited = new Set<fhir4.FhirResource>()

  const visit = (resource: fhir4.FhirResource) => {
    if (visited.has(resource)) return
    visited.add(resource)
    if (resource.resourceType === 'OperationOutcome') {
      issues.push(...(resource.issue ?? []))
    }
    if (resource.resourceType === 'Bundle') {
      resource.entry?.forEach((entry) => {
        if (entry.resource) visit(entry.resource)
      })
    }
    if ('contained' in resource) {
      resource.contained?.forEach(visit)
    }
  }

  visit(bundle)
  return issues
}
