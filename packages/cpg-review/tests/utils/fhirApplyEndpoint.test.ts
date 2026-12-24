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

  it.each([
    ['R4', '$r5.apply', '$apply'],
    ['R5', '$apply', '$r5.apply'],
  ] as const)(
    'selects %s server operation for an instance without changing query parameters',
    (version, originalOperation, expectedOperation) => {
      expect(
        resolveApplyEndpoint(
          `https://fhir.example.org/fhir/PlanDefinition/{id}/${originalOperation}?mode=test`,
          'plan-123',
          version
        ).url
      ).toBe(
        `https://fhir.example.org/fhir/PlanDefinition/plan-123/${expectedOperation}?mode=test`
      )
    }
  )

  it('preserves type-level and custom operations', () => {
    const typeEndpoint =
      'https://fhir.example.org/fhir/PlanDefinition/$r5.apply'
    expect(resolveApplyEndpoint(typeEndpoint, 'plan', 'R4').url).toBe(
      typeEndpoint
    )
    expect(
      resolveApplyEndpoint(
        'https://fhir.example.org/fhir/PlanDefinition/{id}/$custom',
        'plan'
      ).url
    ).toContain('/plan/$custom')
    expect(
      resolveApplyEndpoint(
        'https://fhir.example.org/fhir/PlanDefinition/{id}/$custom',
        'plan',
        'R5'
      ).url
    ).toContain('/plan/$custom')
  })
})
