import BrowserResolver from '../resolver/browser'
import { fhirClient } from 'utils/fhirClient'
import { is } from '../helpers'

export interface FhirServerPlanDefinitions {
  resolver: BrowserResolver
  planDefinitions: fhir4.PlanDefinition[]
}

export async function fetchPlanDefinitionsFromFhirServer(
  endpoint: string
): Promise<FhirServerPlanDefinitions> {
  const baseUrl = endpoint.trim()
  let parsedUrl: URL

  try {
    parsedUrl = new URL(baseUrl)
  } catch {
    throw new Error('Enter a valid FHIR server URL.')
  }

  if (parsedUrl.protocol !== 'http:' && parsedUrl.protocol !== 'https:') {
    throw new Error('FHIR server URL must use HTTP or HTTPS.')
  }

  const resolver = new BrowserResolver()
  const planDefinitions = new Map<string, fhir4.PlanDefinition>()
  const visitedPages = new Set<string>()
  let path = 'PlanDefinition'
  let params: Record<string, string> | undefined = { _count: '1000' }

  while (true) {
    const result = await fhirClient<fhir4.Bundle>(baseUrl, { path, params })
    if (!result.ok) {
      throw new Error(
        `Unable to retrieve PlanDefinitions: ${result.error.message}`
      )
    }

    const bundle = result.data
    if (
      bundle.resourceType !== 'Bundle' ||
      (bundle.entry != null && !Array.isArray(bundle.entry))
    ) {
      throw new Error('FHIR server did not return a search Bundle.')
    }

    resolver.addResourcesFromBundle(bundle)
    bundle.entry?.forEach(({ resource }) => {
      if (!is.PlanDefinition(resource)) return
      const key = resource.url ?? `PlanDefinition/${resource.id ?? ''}`
      planDefinitions.set(key, resource)
    })

    const nextPage = bundle.link?.find((link) => link.relation === 'next')?.url
    if (!nextPage) break
    if (visitedPages.has(nextPage)) {
      throw new Error('FHIR server returned a repeated search page.')
    }
    visitedPages.add(nextPage)
    path = nextPage
    params = undefined
  }

  return { resolver, planDefinitions: Array.from(planDefinitions.values()) }
}
