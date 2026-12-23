import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import UploadSection, { UploadSectionProps } from '@/components/UploadSection'
import { clearPackage, savePackage } from 'utils/packageStorage'
import { fetchPlanDefinitionsFromFhirServer } from 'utils/fhirServerPlanDefinitions'
import { message } from 'antd'
import BrowserResolver from 'resolver/browser'

jest.mock('utils/packageStorage', () => ({
  clearPackage: jest.fn().mockResolvedValue(undefined),
  savePackage: jest.fn().mockResolvedValue('current'),
}))

jest.mock('utils/fhirServerPlanDefinitions', () => ({
  fetchPlanDefinitionsFromFhirServer: jest.fn(),
}))

const mockPlanDefinition = {
  resourceType: 'PlanDefinition',
  id: 'test-plan',
  url: 'http://example.org/PlanDefinition/test-plan',
  title: 'Test Plan',
}

jest.mock('resolver/browser', () => ({
  __esModule: true,
  default: class MockBrowserResolver {
    resourcesByCanonical = {
      [mockPlanDefinition.url]: mockPlanDefinition,
    }
    resourcesByReference = {}

    async decompress() {
      return this
    }
  },
}))

const makeProps = (
  overrides: Partial<UploadSectionProps> = {}
): UploadSectionProps => ({
  setResolver: jest.fn(),
  setPlanDefinition: jest.fn(),
  resolver: undefined,
  packageTypePayload: 'file',
  setPackageTypePayload: jest.fn(),
  endpointPayload: undefined,
  setEndpointPayload: jest.fn(),
  fileList: [],
  setFileList: jest.fn(),
  planDefinitionSelectionOptions: undefined,
  setPlanDefinitionSelectionOptions: jest.fn(),
  planDefinitionPayload: undefined,
  setPlanDefinitionPayload: jest.fn(),
  setShowUploadPage: jest.fn(),
  ...overrides,
})

describe('UploadSection local file upload', () => {
  beforeEach(() => {
    localStorage.clear()
    Object.defineProperty(window, 'fetch', {
      configurable: true,
      writable: true,
      value: jest.fn(),
    })
  })

  afterEach(() => {
    jest.useRealTimers()
    jest.restoreAllMocks()
  })

  it('renders file and endpoint forms without named Form.Item warnings', () => {
    const consoleError = jest.spyOn(console, 'error').mockImplementation()
    const { rerender } = render(<UploadSection {...makeProps()} />)

    rerender(<UploadSection {...makeProps({ packageTypePayload: 'rest' })} />)

    expect(
      consoleError.mock.calls.some((args) =>
        args.some(
          (arg) =>
            typeof arg === 'string' &&
            arg.includes('must have a single child element')
        )
      )
    ).toBe(false)
  })

  it('processes accepted files in memory instead of posting to the page', async () => {
    const setResolver = jest.fn()
    const setPlanDefinitionSelectionOptions = jest.fn()
    const setFileList = jest.fn()

    const { container } = render(
      <UploadSection
        {...makeProps({
          setResolver,
          setPlanDefinitionSelectionOptions,
          setFileList,
        })}
      />
    )

    const input = container.querySelector('input[type="file"]')
    expect(input).not.toBeNull()

    await userEvent.upload(
      input as HTMLInputElement,
      new File(['fake package bytes'], 'package.r4.tgz', {
        type: 'application/gzip',
      })
    )

    await waitFor(() => {
      expect(setResolver).toHaveBeenCalledWith(
        expect.objectContaining({
          resourcesByCanonical: {
            [mockPlanDefinition.url]: mockPlanDefinition,
          },
        })
      )
    })

    expect(setFileList).toHaveBeenCalledWith([expect.any(File)])
    await waitFor(() =>
      expect(savePackage).toHaveBeenCalledWith(expect.any(File))
    )
    expect(clearPackage).toHaveBeenCalled()
    expect(localStorage.getItem('resolver')).toBeNull()
    expect(setPlanDefinitionSelectionOptions).toHaveBeenCalledWith([
      expect.objectContaining({
        label: 'Test Plan',
        planDefinition: mockPlanDefinition,
        type: 'Plan Definition',
      }),
    ])
    expect(window.fetch).not.toHaveBeenCalled()
    expect(
      screen.getByText('Click or drag files to this area to upload')
    ).toBeInTheDocument()
  })

  it('keeps content usable and warns if package persistence fails', async () => {
    const setResolver = jest.fn()
    const warning = jest.spyOn(message, 'warning').mockImplementation(jest.fn())
    jest.mocked(savePackage).mockRejectedValueOnce(new Error('Storage full'))
    jest.spyOn(console, 'error').mockImplementation()
    const { container } = render(
      <UploadSection {...makeProps({ setResolver })} />
    )

    await userEvent.upload(
      container.querySelector('input[type="file"]') as HTMLInputElement,
      new File(['package'], 'package.tgz', { type: 'application/gzip' })
    )

    await waitFor(() =>
      expect(warning).toHaveBeenCalledWith(
        expect.stringContaining('will not be saved between sessions')
      )
    )
    expect(setResolver).toHaveBeenCalled()
  })

  it('loads PlanDefinitions directly from a FHIR server endpoint', async () => {
    jest.useFakeTimers()
    const setResolver = jest.fn()
    const setPlanDefinitionSelectionOptions = jest.fn()
    const serverResolver = new BrowserResolver()
    jest.mocked(fetchPlanDefinitionsFromFhirServer).mockResolvedValueOnce({
      resolver: serverResolver,
      planDefinitions: [mockPlanDefinition as fhir4.PlanDefinition],
    })

    render(
      <UploadSection
        {...makeProps({
          packageTypePayload: 'fhir-server',
          setResolver,
          setPlanDefinitionSelectionOptions,
        })}
      />
    )
    fireEvent.change(screen.getByPlaceholderText('https://example.org/fhir'), {
      target: { value: 'https://fhir.example.org/fhir' },
    })

    await act(async () => {
      jest.advanceTimersByTime(2000)
      await Promise.resolve()
      await Promise.resolve()
    })

    expect(fetchPlanDefinitionsFromFhirServer).toHaveBeenCalledWith(
      'https://fhir.example.org/fhir'
    )
    expect(setResolver).toHaveBeenCalledWith(serverResolver)
    expect(setPlanDefinitionSelectionOptions).toHaveBeenCalledWith([
      expect.objectContaining({
        value: mockPlanDefinition.url,
        planDefinition: mockPlanDefinition,
      }),
    ])
  })
})
