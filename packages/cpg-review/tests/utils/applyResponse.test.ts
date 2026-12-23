// cspell:ignore fhir4
import {
  getApplyOutcomeIssues,
  normalizeApplyResponse,
} from 'utils/applyResponse'

const planDefinition: fhir4.PlanDefinition = {
  resourceType: 'PlanDefinition',
  id: 'plan-123',
  url: 'https://example.org/PlanDefinition/plan-123',
  status: 'active',
}

describe('normalizeApplyResponse', () => {
  it('wraps a standard CarePlan response and its activities in a display Bundle', () => {
    const carePlan: fhir4.CarePlan = {
      resourceType: 'CarePlan',
      id: 'result-1',
      status: 'active',
      intent: 'proposal',
      subject: { reference: 'Patient/example' },
      activity: [
        {
          detail: {
            status: 'not-started',
            description: 'Schedule follow-up',
          },
        },
      ],
    }

    const result = normalizeApplyResponse(carePlan, planDefinition)

    expect(result.entry?.map((entry) => entry.resource?.resourceType)).toEqual([
      'RequestGroup',
      'CarePlan',
    ])
    const requestGroup = result.entry?.[0].resource as fhir4.RequestGroup
    expect(requestGroup.instantiatesCanonical).toEqual([planDefinition.url])
    expect(requestGroup.action?.[0].title).toBe('Schedule follow-up')
    expect(requestGroup.action?.[0].description).toContain(
      'Status: not-started'
    )
  })

  describe('getApplyOutcomeIssues', () => {
    it('finds contained and standalone outcomes without duplicating shared resources', () => {
      const outcome: fhir4.OperationOutcome = {
        resourceType: 'OperationOutcome',
        issue: [
          {
            severity: 'warning',
            code: 'processing',
            diagnostics: 'Check data',
          },
        ],
      }
      const bundle: fhir4.Bundle = {
        resourceType: 'Bundle',
        type: 'collection',
        entry: [
          {
            resource: {
              resourceType: 'RequestGroup',
              status: 'active',
              intent: 'proposal',
              contained: [outcome],
            },
          },
          { resource: outcome },
        ],
      }

      expect(getApplyOutcomeIssues(bundle)).toEqual(outcome.issue)
    })
  })

  it('accepts a CarePlan returned as a Parameters resource', () => {
    const carePlan: fhir4.CarePlan = {
      resourceType: 'CarePlan',
      status: 'active',
      intent: 'proposal',
      subject: { reference: 'Patient/example' },
    }

    expect(
      normalizeApplyResponse(
        {
          resourceType: 'Parameters',
          parameter: [{ name: 'return', resource: carePlan }],
        },
        planDefinition
      ).entry?.[0].resource
    ).toBe(carePlan)
  })
})
