import {
  isInstanceLevelApplyEndpoint,
  resolveApplyEndpoint,
} from 'utils/fhirApplyEndpoint'

describe('FHIR PlanDefinition apply endpoint', () => {
  it('substitutes the selected PlanDefinition ID in an instance-level endpoint', () => {
    const endpoint = resolveApplyEndpoint(
      'https://fhir.example.org/fhir/PlanDefinition/{id}/$apply',
      'plan-123'
    )

    expect(endpoint).toEqual({
      url: 'https://fhir.example.org/fhir/PlanDefinition/plan-123/$apply',
      instanceLevel: true,
    })
    expect(
      isInstanceLevelApplyEndpoint(
        'https://fhir.example.org/fhir/PlanDefinition/{id}/$apply'
      )
    ).toBe(true)
  })

  it('keeps type-level endpoints unchanged and requires an ID for instance-level calls', () => {
    expect(
      resolveApplyEndpoint(
        'https://fhir.example.org/fhir/PlanDefinition/$apply',
        'plan-123'
      )
    ).toEqual({
      url: 'https://fhir.example.org/fhir/PlanDefinition/$apply',
      instanceLevel: false,
    })
    expect(() =>
      resolveApplyEndpoint(
        'https://fhir.example.org/fhir/PlanDefinition/{id}/$apply',
        undefined
      )
    ).toThrow('The selected PlanDefinition has no ID')
  })
})
