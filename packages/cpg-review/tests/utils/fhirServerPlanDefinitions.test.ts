import { fhirClient } from 'utils/fhirClient'
import { fetchPlanDefinitionsFromFhirServer } from 'utils/fhirServerPlanDefinitions'

jest.mock('utils/fhirClient', () => ({
  fhirClient: jest.fn(),
}))

const mockFhirClient = fhirClient as jest.MockedFunction<typeof fhirClient>

const makeSearchBundle = (
  resources: fhir4.FhirResource[],
  next?: string
): fhir4.Bundle =>
  ({
    resourceType: 'Bundle',
    type: 'searchset',
    entry: resources.map((resource) => ({ resource })),
    link: next ? [{ relation: 'next', url: next }] : undefined,
  } as fhir4.Bundle)

describe('fetchPlanDefinitionsFromFhirServer', () => {
  beforeEach(() => {
    mockFhirClient.mockReset()
  })

  it('loads PlanDefinitions from all FHIR search pages into a resolver', async () => {
    const firstPlan: fhir4.PlanDefinition = {
      resourceType: 'PlanDefinition',
      id: 'first',
      url: 'https://example.org/PlanDefinition/first',
      status: 'active',
    }
    const secondPlan: fhir4.PlanDefinition = {
      resourceType: 'PlanDefinition',
      id: 'second',
      url: 'https://example.org/PlanDefinition/second',
      status: 'active',
    }
    mockFhirClient
      .mockResolvedValueOnce({
        ok: true,
        data: makeSearchBundle(
          [firstPlan],
          'https://fhir.example.org/PlanDefinition?_getpages=page2'
        ),
      })
      .mockResolvedValueOnce({
        ok: true,
        data: makeSearchBundle([secondPlan]),
      })

    const result = await fetchPlanDefinitionsFromFhirServer(
      'https://fhir.example.org/fhir'
    )

    expect(result.planDefinitions).toEqual([firstPlan, secondPlan])
    expect(result.resolver.resolveCanonical(firstPlan.url)).toEqual(firstPlan)
    expect(result.resolver.resolveCanonical(secondPlan.url)).toEqual(secondPlan)
    expect(mockFhirClient).toHaveBeenNthCalledWith(
      1,
      'https://fhir.example.org/fhir',
      { path: 'PlanDefinition', params: { _count: '1000' } }
    )
    expect(mockFhirClient).toHaveBeenNthCalledWith(
      2,
      'https://fhir.example.org/fhir',
      {
        path: 'https://fhir.example.org/PlanDefinition?_getpages=page2',
        params: undefined,
      }
    )
  })

  it('accepts an empty search Bundle and rejects non-HTTP endpoints', async () => {
    mockFhirClient.mockResolvedValueOnce({
      ok: true,
      data: { resourceType: 'Bundle', type: 'searchset' } as fhir4.Bundle,
    })

    const result = await fetchPlanDefinitionsFromFhirServer(
      'https://fhir.example.org/fhir'
    )
    expect(result.planDefinitions).toEqual([])
    await expect(
      fetchPlanDefinitionsFromFhirServer('file:///tmp/fhir')
    ).rejects.toThrow('FHIR server URL must use HTTP or HTTPS.')
  })
})
