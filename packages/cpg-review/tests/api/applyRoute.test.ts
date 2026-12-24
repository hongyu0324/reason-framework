jest.mock('next/server', () => ({
  NextResponse: {
    json: (body: unknown, init?: { status?: number }) => ({
      status: init?.status ?? 200,
      json: async () => body,
    }),
  },
}))

import { POST } from '../../src/app/api/apply/route'

const originalDockerHost = process.env.CPG_REVIEW_DOCKER_HOST_INTERNAL

const makeRequest = (overrides = {}) =>
  ({
    json: async () => ({
      dataPayload: undefined,
      subjectPayload: 'Patient/example',
      cpgEngineEndpointPayload:
        'http://localhost:8080/fhir/PlanDefinition/$r5.apply',
      contentEndpointPayload: 'http://localhost:8080/fhir',
      txEndpointPayload: 'http://127.0.0.1:8080/fhir',
      dataEndpointPayload: 'http://localhost:8080/fhir',
      planDefinition: {
        resourceType: 'PlanDefinition',
        status: 'active',
      },
      questionnaire: undefined,
      ...overrides,
    }),
  } as any)

const makeFetchResponse = (body: unknown, status = 200) => ({
  ok: status >= 200 && status < 300,
  status,
  json: async () => body,
})

describe('apply route endpoint translation', () => {
  beforeEach(() => {
    process.env.CPG_REVIEW_DOCKER_HOST_INTERNAL = 'host.docker.internal'
    global.fetch = jest.fn()
  })

  afterEach(() => {
    process.env.CPG_REVIEW_DOCKER_HOST_INTERNAL = originalDockerHost
    jest.restoreAllMocks()
  })

  it('uses Docker-reachable URLs for the engine fetch and embedded endpoint resources', async () => {
    ;(global.fetch as jest.Mock).mockResolvedValue(
      makeFetchResponse({ resourceType: 'Bundle', type: 'collection' })
    )

    await POST(makeRequest())

    expect(global.fetch).toHaveBeenCalledWith(
      'http://host.docker.internal:8080/fhir/PlanDefinition/$r5.apply',
      expect.objectContaining({ method: 'POST' })
    )

    const body = JSON.parse((global.fetch as jest.Mock).mock.calls[0][1].body)
    const endpointAddresses = body.parameter
      .filter(
        (parameter: any) => parameter.resource?.resourceType === 'Endpoint'
      )
      .map((parameter: any) => parameter.resource.address)

    expect(endpointAddresses).toEqual([
      'http://host.docker.internal:8080/fhir',
      'http://host.docker.internal:8080/fhir',
      'http://host.docker.internal:8080/fhir',
    ])
  })

  it('uses the selected PlanDefinition ID and standard instance-level parameters', async () => {
    ;(global.fetch as jest.Mock).mockResolvedValue(
      makeFetchResponse({
        resourceType: 'CarePlan',
        status: 'active',
        intent: 'proposal',
        subject: { reference: 'Patient/example' },
      })
    )

    const response = await POST(
      makeRequest({
        includeRequestDetails: true,
        cpgEngineEndpointPayload:
          'http://localhost:8080/fhir/PlanDefinition/{id}/$apply',
        planDefinition: {
          resourceType: 'PlanDefinition',
          id: 'plan-example',
          status: 'active',
        },
      })
    )

    expect(global.fetch).toHaveBeenCalledWith(
      'http://host.docker.internal:8080/fhir/PlanDefinition/plan-example/$apply',
      expect.objectContaining({ method: 'POST' })
    )
    const body = JSON.parse((global.fetch as jest.Mock).mock.calls[0][1].body)
    expect(body.parameter).toEqual([
      { name: 'subject', valueString: 'Patient/example' },
    ])
    const result = await response.json()
    expect(result.request).toEqual(body)
    expect(result.response.resourceType).toBe('CarePlan')
  })

  it('rejects bundle input for standard instance-level apply', async () => {
    const response = await POST(
      makeRequest({
        cpgEngineEndpointPayload:
          'http://localhost:8080/fhir/PlanDefinition/{id}/$apply',
        planDefinition: {
          resourceType: 'PlanDefinition',
          id: 'plan-example',
          status: 'active',
        },
        dataPayload: { resourceType: 'Bundle', type: 'collection' },
      })
    )

    expect(response.status).toBe(400)
    expect(global.fetch).not.toHaveBeenCalled()
  })

  it('uses the selected R5 operation with the instance-level subject request', async () => {
    ;(global.fetch as jest.Mock).mockResolvedValue(
      makeFetchResponse({ resourceType: 'Bundle', type: 'collection' })
    )

    await POST(
      makeRequest({
        cpgEngineEndpointPayload:
          'http://localhost:8080/fhir/PlanDefinition/{id}/$apply',
        applyVersion: 'R5',
        planDefinition: {
          resourceType: 'PlanDefinition',
          id: 'plan-example',
          status: 'active',
        },
      })
    )

    expect(global.fetch).toHaveBeenCalledWith(
      'http://host.docker.internal:8080/fhir/PlanDefinition/plan-example/$r5.apply',
      expect.objectContaining({ method: 'POST' })
    )
    expect(
      JSON.parse((global.fetch as jest.Mock).mock.calls[0][1].body).parameter
    ).toEqual([{ name: 'subject', valueString: 'Patient/example' }])
  })

  it('reports the selected R5 operation name in errors', async () => {
    ;(global.fetch as jest.Mock).mockResolvedValue(
      makeFetchResponse(
        {
          resourceType: 'OperationOutcome',
          issue: [{ severity: 'error', code: 'processing' }],
        },
        400
      )
    )

    const response = await POST(
      makeRequest({
        cpgEngineEndpointPayload:
          'http://localhost:8080/fhir/PlanDefinition/{id}/$apply',
        applyVersion: 'R5',
        planDefinition: {
          resourceType: 'PlanDefinition',
          id: 'plan-example',
          status: 'active',
        },
        includeRequestDetails: true,
      })
    )
    const result = await response.json()

    expect(result.message).toContain('Error running $r5.apply')
  })

  it('returns user-facing endpoint names in downstream error messages', async () => {
    ;(global.fetch as jest.Mock).mockResolvedValue(
      makeFetchResponse(
        {
          issue: [
            {
              diagnostics:
                'Unable to resolve http://host.docker.internal:8080/fhir',
            },
          ],
        },
        400
      )
    )

    const response = await POST(makeRequest())
    const json = await response.json()

    expect(json.message).toContain('http://localhost:8080/fhir')
    expect(json.message).not.toContain('host.docker.internal')
  })

  it('includes the engine request and original response for opted-in errors', async () => {
    const outcome = {
      resourceType: 'OperationOutcome',
      issue: [
        { severity: 'error', code: 'processing', diagnostics: 'Invalid input' },
      ],
    }
    ;(global.fetch as jest.Mock).mockResolvedValue(
      makeFetchResponse(outcome, 400)
    )

    const response = await POST(makeRequest({ includeRequestDetails: true }))
    const result = await response.json()

    expect(response.status).toBe(400)
    expect(result.request).toEqual(
      JSON.parse((global.fetch as jest.Mock).mock.calls[0][1].body)
    )
    expect(result.response).toEqual(outcome)
    expect(result.message).toContain('Error running $r5.apply')
  })
})
