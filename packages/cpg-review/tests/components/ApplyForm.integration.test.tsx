import React from 'react'
import { message } from 'antd'
import {
  render,
  screen,
  waitFor,
  fireEvent,
  within,
} from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import ApplyForm from '../../src/app/components/apply-form/ApplyForm'

// Mock next/navigation and heavy child components to keep tests fast
jest.mock('../../src/app/components/apply-form/QuestionnaireRenderer', () => ({
  __esModule: true,
  default: () => <div>QuestionnaireRenderer</div>,
}))

jest.mock('helpers', () => ({
  is: {
    Bundle: jest.fn((v: any) => v?.resourceType === 'Bundle'),
    Parameters: jest.fn((v: any) => v?.resourceType === 'Parameters'),
    PlanDefinition: jest.fn(() => false),
    ActivityDefinition: jest.fn(() => false),
    QuestionnaireResponse: jest.fn(
      (v: any) => v?.resourceType === 'QuestionnaireResponse'
    ),
  },
  isMarkdown: jest.fn(() => false),
  formatMarkdown: jest.fn((v: string) => v),
  notEmpty: jest.fn((v: any) => v != null),
}))

jest.mock('page', () => ({}), { virtual: true })

jest.mock('api/apply/route', () => ({
  ApplyPayload: undefined, // type-only export, no runtime value needed
}))

jest.mock('utils/recentPatientsStore', () => ({
  addPatient: jest.fn(),
  renderPatientName: jest.fn((names: any[]) => names?.[0]?.family ?? 'Unknown'),
  getAllPatients: jest.fn(() => []),
  getPackageCatalog: jest.fn(() => []),
  getPatientIdFromBundleJson: jest.requireActual('utils/recentPatientsStore')
    .getPatientIdFromBundleJson,
  makeBundlePatientSummary: jest.requireActual('utils/recentPatientsStore')
    .makeBundlePatientSummary,
}))

jest.mock('utils/fhirClient', () => ({
  fhirClient: jest.fn(),
}))

import {
  addPatient,
  getAllPatients,
  getPackageCatalog,
} from 'utils/recentPatientsStore'
import { fhirClient } from 'utils/fhirClient'

const mockAddPatient = addPatient as jest.MockedFunction<typeof addPatient>
const mockGetAllPatients = getAllPatients as jest.MockedFunction<
  typeof getAllPatients
>
const mockGetPackageCatalog = getPackageCatalog as jest.MockedFunction<
  typeof getPackageCatalog
>
const mockFhirClient = fhirClient as jest.MockedFunction<typeof fhirClient>

const PLAN_DEF: fhir4.PlanDefinition = {
  resourceType: 'PlanDefinition',
  id: 'test-plan',
  status: 'active',
  url: 'http://example.com/PlanDefinition/test-plan',
}

const PACKAGE_ENTRY = {
  id: 'Test123',
  resourceType: 'Bundle' as const,
  name: 'Eve Pack [Bundle/Test123]',
  dob: undefined,
  gender: undefined,
  source: 'package' as const,
  resourceCount: 2,
  resourceTypes: ['Patient', 'Observation'],
  json: JSON.stringify({
    resourceType: 'Bundle',
    type: 'collection',
    entry: [
      {
        resource: {
          resourceType: 'Patient',
          id: 'pkg-1',
          name: [{ given: ['Eve'], family: 'Pack' }],
          birthDate: '1980-01-01',
          gender: 'female',
        },
      },
      {
        resource: {
          resourceType: 'Observation',
          id: 'obs-1',
          status: 'final',
          code: { text: 'Heart Rate' },
          subject: { reference: 'Patient/pkg-1' },
        },
      },
    ],
  }),
  addedAt: new Date().toISOString(),
}

function renderForm(extra?: Partial<React.ComponentProps<typeof ApplyForm>>) {
  const setRequestsBundle = jest.fn()
  const setContextReference = jest.fn()
  const setSidePanelView = jest.fn()

  return render(
    <ApplyForm
      resolver={undefined}
      planDefinition={PLAN_DEF}
      contentEndpoint={undefined}
      setRequestsBundle={setRequestsBundle}
      setContextReference={setContextReference}
      setSidePanelView={setSidePanelView}
      {...extra}
    />
  )
}

describe('FHIR Bundle Select replaces manual JSON entry', () => {
  beforeEach(() => {
    jest.clearAllMocks()
    localStorage.clear()
    sessionStorage.clear()
    mockGetAllPatients.mockReturnValue([PACKAGE_ENTRY as any])
    mockGetPackageCatalog.mockReturnValue([PACKAGE_ENTRY as any])
  })

  it('does not render manual JSON controls and instead renders FHIR Bundle Select', async () => {
    renderForm()

    expect(
      screen.getByRole('heading', { name: /FHIR Bundle Select/i })
    ).toBeInTheDocument()
    expect(screen.getByPlaceholderText('Search bundles')).toBeInTheDocument()
    expect(screen.queryByText(/Context Data/i)).not.toBeInTheDocument()
    expect(
      screen.queryByPlaceholderText('Patient/Patient-1')
    ).not.toBeInTheDocument()
  })
})

describe('FHIR instance-level PlanDefinition $apply', () => {
  beforeEach(() => {
    jest.clearAllMocks()
    localStorage.clear()
    localStorage.setItem(
      'endpointsConfig',
      JSON.stringify({
        cpgEngineEndpoint:
          'http://localhost:8080/fhir/PlanDefinition/{id}/$apply',
        contentEndpoint: '',
        txEndpoint: '',
        dataEndpoint: 'http://localhost:8080/fhir',
      })
    )
    mockGetAllPatients.mockReturnValue([])
  })

  it('submits the subject and renders a standard CarePlan response', async () => {
    const originalFetch = global.fetch
    global.fetch = jest.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({
        request: {
          resourceType: 'Parameters',
          parameter: [{ name: 'subject', valueString: 'Patient/fhir-pt' }],
        },
        response: {
          resourceType: 'CarePlan',
          id: 'apply-result',
          status: 'active',
          intent: 'proposal',
          subject: { reference: 'Patient/fhir-pt' },
          activity: [
            {
              detail: {
                status: 'not-started',
                description: 'Schedule follow-up',
              },
            },
          ],
        },
      }),
    }) as typeof fetch

    try {
      renderForm()

      await userEvent.selectOptions(
        screen.getByLabelText('Apply Version'),
        'R5'
      )
      await userEvent.click(screen.getByText('FHIR Data Endpoint'))
      await userEvent.click(
        screen.getByRole('button', { name: /select fhir patient/i })
      )
      await userEvent.click(screen.getByRole('button', { name: /^apply$/i }))

      await waitFor(() => {
        expect(global.fetch).toHaveBeenCalledWith(
          '/api/apply',
          expect.objectContaining({ method: 'POST' })
        )
        expect(screen.getByText('Applied!')).toBeInTheDocument()
        expect(
          screen.getByRole('heading', { name: 'Apply Results' })
        ).toBeInTheDocument()
        expect(screen.getByText('Schedule follow-up')).toBeInTheDocument()
        expect(
          screen.getByText('Request JSON').parentElement
        ).not.toHaveAttribute('open')
        expect(
          screen.getByText('Response JSON').parentElement
        ).not.toHaveAttribute('open')
        const responseJson = screen.getByTestId('apply-response-json')
        expect(responseJson.textContent).toContain('"resourceType": "CarePlan"')
        expect(responseJson.textContent).not.toContain(
          '"resourceType": "RequestGroup"'
        )
      })
      await userEvent.click(screen.getByText('Request JSON'))
      await userEvent.click(screen.getByText('Response JSON'))
      expect(screen.getByText('Request JSON').parentElement).toHaveAttribute(
        'open'
      )
      expect(screen.getByText('Response JSON').parentElement).toHaveAttribute(
        'open'
      )
      expect(screen.getByTestId('apply-request-json').textContent).toContain(
        '"valueString": "Patient/fhir-pt"'
      )

      const requestBody = JSON.parse(
        (global.fetch as jest.Mock).mock.calls[0][1].body
      )
      expect(requestBody.cpgEngineEndpointPayload).toBe(
        'http://localhost:8080/fhir/PlanDefinition/{id}/$apply'
      )
      expect(requestBody.subjectPayload).toBe('Patient/fhir-pt')
      expect(requestBody.applyVersion).toBe('R5')
      expect(requestBody.dataPayload).toBeUndefined()
      expect(requestBody.includeRequestDetails).toBe(true)
    } finally {
      global.fetch = originalFetch
    }
  })

  it('shows contained engine errors instead of presenting the response as applied', async () => {
    const originalFetch = global.fetch
    const diagnostic =
      'Condition expression BPUncontrolled encountered exception: Values FHIR.dateTime and FHIR.dateTime are not comparable'
    const setRequestsBundle = jest.fn()
    global.fetch = jest.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({
        request: { resourceType: 'Parameters', parameter: [] },
        response: {
          resourceType: 'Parameters',
          parameter: [
            {
              name: 'return',
              resource: {
                resourceType: 'Bundle',
                type: 'collection',
                entry: [
                  {
                    resource: {
                      resourceType: 'RequestGroup',
                      id: 'result',
                      status: 'active',
                      intent: 'proposal',
                      contained: [
                        {
                          resourceType: 'OperationOutcome',
                          id: 'outcome',
                          issue: [
                            {
                              severity: 'error',
                              code: 'exception',
                              diagnostics: diagnostic,
                            },
                          ],
                        },
                      ],
                    },
                  },
                ],
              },
            },
          ],
        },
      }),
    }) as typeof fetch

    try {
      renderForm({ setRequestsBundle })
      await userEvent.click(screen.getByText('FHIR Data Endpoint'))
      await userEvent.click(
        screen.getByRole('button', { name: /select fhir patient/i })
      )
      await userEvent.click(screen.getByRole('button', { name: /^apply$/i }))

      await waitFor(() => {
        expect(screen.getByText(/Engine diagnostics/)).toBeInTheDocument()
        expect(screen.getByText(`error: ${diagnostic}`)).toBeInTheDocument()
        expect(screen.queryByText('Applied!')).not.toBeInTheDocument()
      })
      expect(setRequestsBundle).toHaveBeenLastCalledWith(undefined)
      expect(screen.getByTestId('apply-response-json').textContent).toContain(
        '"resourceType": "Parameters"'
      )
    } finally {
      global.fetch = originalFetch
    }
  })

  it('keeps request and response available when the engine returns an HTTP error', async () => {
    const originalFetch = global.fetch
    global.fetch = jest.fn().mockResolvedValue({
      ok: false,
      status: 400,
      json: async () => ({
        message: 'Error running $apply (HTTP 400).',
        request: {
          resourceType: 'Parameters',
          parameter: [{ name: 'subject', valueString: 'Patient/fhir-pt' }],
        },
        response: {
          resourceType: 'OperationOutcome',
          issue: [{ severity: 'error', code: 'invalid' }],
        },
      }),
    }) as typeof fetch

    try {
      renderForm()
      await userEvent.click(screen.getByText('FHIR Data Endpoint'))
      await userEvent.click(
        screen.getByRole('button', { name: /select fhir patient/i })
      )
      await userEvent.click(screen.getByRole('button', { name: /^apply$/i }))

      expect(
        await screen.findByText('Error running $apply (HTTP 400).')
      ).toBeInTheDocument()
      expect(screen.queryByText('Applied!')).not.toBeInTheDocument()
      expect(
        screen.getByText('Request JSON').parentElement
      ).not.toHaveAttribute('open')
      expect(
        screen.getByText('Response JSON').parentElement
      ).not.toHaveAttribute('open')
      await userEvent.click(screen.getByText('Response JSON'))
      expect(screen.getByTestId('apply-response-json').textContent).toContain(
        '"resourceType": "OperationOutcome"'
      )
    } finally {
      global.fetch = originalFetch
    }
  })
})

// ── Task 7.5: select patient via FHIR tab → subject updated ──────────────────
// FhirPatientSearchPanel is unit-tested separately; stub it here to keep the
// integration test focused on subject propagation rather than search UX.
jest.mock('components/apply-form/FhirPatientSearchPanel', () => ({
  __esModule: true,
  default: ({
    onPatientSelect,
  }: {
    onPatientSelect: (
      subject: { resourceType: string; id: string },
      summary: any
    ) => void
  }) => (
    <button
      type="button"
      onClick={() =>
        onPatientSelect(
          { resourceType: 'Patient', id: 'fhir-pt' },
          {
            id: 'fhir-pt',
            name: 'Alice Smith',
            dob: '1992-09-01',
            gender: 'female',
            source: 'endpoint',
            endpointUrl: 'http://localhost:8080/fhir',
            addedAt: new Date().toISOString(),
          }
        )
      }
    >
      Select FHIR Patient
    </button>
  ),
}))

describe('Task 7.5 – FHIR tab patient selection updates subject', () => {
  const searchBundle: fhir4.Bundle = {
    resourceType: 'Bundle',
    type: 'searchset',
    entry: [
      {
        resource: {
          resourceType: 'Patient',
          id: 'fhir-pt',
          name: [{ given: ['Alice'], family: 'Smith' }],
          birthDate: '1992-09-01',
          gender: 'female',
        },
      },
    ],
  }

  beforeEach(() => {
    jest.clearAllMocks()
    localStorage.clear()
    sessionStorage.clear()
    mockGetAllPatients.mockReturnValue([])
  })

  it('sets subject to Patient/<id> after selecting a result from the FHIR search panel', async () => {
    renderForm()

    // Switch to FHIR tab (it's enabled because Data Endpoint field defaults to http://localhost:8080/fhir)
    await userEvent.click(screen.getByText('FHIR Data Endpoint'))

    // Use the stub to select a patient
    await userEvent.click(
      screen.getByRole('button', { name: /select fhir patient/i })
    )

    await waitFor(() => {
      const preview = screen.getByTestId('selected-patient-preview')
      expect(preview).toBeInTheDocument()
      expect(
        within(preview).getAllByText('Alice Smith').length
      ).toBeGreaterThan(0)
      expect(within(preview).getByText(/from fhir server/i)).toBeInTheDocument()
    })
  })
})

describe('Package bundle recent selection integration', () => {
  beforeEach(() => {
    jest.clearAllMocks()
    localStorage.clear()
    sessionStorage.clear()
    mockGetAllPatients.mockReturnValue([PACKAGE_ENTRY as any])
    mockGetPackageCatalog.mockReturnValue([PACKAGE_ENTRY as any])
  })

  it('selects package bundle from Recent tab and shows preview/raw JSON from selected bundle', async () => {
    renderForm()

    await userEvent.click(screen.getByText('Recent'))
    expect(screen.getByText('Eve Pack [Bundle/Test123]')).toBeInTheDocument()

    await userEvent.click(
      screen.getByRole('button', {
        name: /select eve pack \[bundle\/test123\]/i,
      })
    )

    await waitFor(() => {
      expect(screen.getByTestId('selected-patient-preview')).toBeInTheDocument()
    })

    await userEvent.click(screen.getByRole('tab', { name: /raw json/i }))

    await waitFor(() => {
      expect(
        screen.getByText(/"resourceType": "Observation"/)
      ).toBeInTheDocument()
    })
  })

  it('browses and selects package bundles from the FHIR Bundle Select tab', async () => {
    renderForm()

    expect(
      screen.getByRole('heading', { name: /FHIR Bundle Select/i })
    ).toBeInTheDocument()
    expect(screen.getByText('Eve Pack [Bundle/Test123]')).toBeInTheDocument()

    await userEvent.type(
      screen.getByPlaceholderText('Search bundles'),
      'Eve Pack'
    )
    await userEvent.click(
      screen.getByRole('button', {
        name: /select eve pack \[bundle\/test123\]/i,
      })
    )

    await waitFor(() => {
      expect(screen.getByTestId('selected-patient-preview')).toBeInTheDocument()
    })
  })

  it('surfaces apply API errors returned by the server', async () => {
    const originalFetch = global.fetch
    const messageErrorSpy = jest.fn()
    const useMessageSpy = jest
      .spyOn(message, 'useMessage')
      .mockReturnValue([
        { error: messageErrorSpy },
        <div key="message-holder" />,
      ] as unknown as ReturnType<typeof message.useMessage>)
    const consoleErrorSpy = jest
      .spyOn(console, 'error')
      .mockImplementation(jest.fn())
    global.fetch = jest.fn().mockResolvedValueOnce({
      ok: false,
      status: 500,
      json: async () => ({
        message:
          'Problem reaching CPG Engine endpoint http://127.0.0.1:8080/fhir/PlanDefinition/$r5.apply: fetch failed. Cause: connect ECONNREFUSED 127.0.0.1:8080',
      }),
    }) as typeof fetch

    try {
      renderForm()

      await userEvent.click(
        screen.getByRole('button', {
          name: /select eve pack \[bundle\/test123\]/i,
        })
      )

      await userEvent.click(screen.getByRole('button', { name: /^apply$/i }))

      await waitFor(() => {
        expect(messageErrorSpy).toHaveBeenCalledWith(
          'Problem reaching CPG Engine endpoint http://127.0.0.1:8080/fhir/PlanDefinition/$r5.apply: fetch failed. Cause: connect ECONNREFUSED 127.0.0.1:8080'
        )
      })
    } finally {
      global.fetch = originalFetch
      useMessageSpy.mockRestore()
      consoleErrorSpy.mockRestore()
    }
  })
})
