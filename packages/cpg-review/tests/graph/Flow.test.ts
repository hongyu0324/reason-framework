import Flow from '../../src/app/graph/Flow'
import BrowserResolver from '../../src/app/resolver/browser'

jest.mock('uuid', () => {
  let nextId = 0
  return { v4: () => String(nextId++) }
})

describe('Flow circular references', () => {
  let warning: jest.SpyInstance

  beforeEach(() => {
    warning = jest.spyOn(console, 'warn').mockImplementation(() => {})
  })

  afterEach(() => {
    warning.mockRestore()
  })

  it('stops a cycle through nested actions and preserves repeated sibling references', () => {
    const root: fhir4.PlanDefinition = {
      resourceType: 'PlanDefinition',
      status: 'active',
      url: 'http://example.org/root',
      action: [
        { title: 'First', definitionCanonical: 'http://example.org/child' },
        { title: 'Second', definitionCanonical: 'http://example.org/child' },
      ],
    }
    const child: fhir4.PlanDefinition = {
      resourceType: 'PlanDefinition',
      status: 'active',
      url: 'http://example.org/child',
      action: [
        {
          title: 'Group',
          action: [
            {
              title: 'Back to root',
              definitionCanonical: 'http://example.org/root|1.0',
            },
          ],
        },
      ],
    }
    const resolver = new BrowserResolver().addResourcesFromBundle({
      resourceType: 'Bundle',
      type: 'collection',
      entry: [{ resource: { ...root } }, { resource: child }],
    })

    const flow = new Flow(root, resolver).generateInitialFlow()
    const labels = flow.nodes?.map((node) => node.data.label)

    expect(labels).toEqual(expect.arrayContaining(['First', 'Second', 'Group']))
    expect(labels?.filter((label) => label === 'Group')).toHaveLength(2)
    const circular = flow.nodes?.filter((node) =>
      node.data.label?.includes('circular reference')
    )
    expect(circular).toHaveLength(2)
    expect(
      circular?.every((node) => node.data.handle.join() === 'target')
    ).toBe(true)
    expect(warning).toHaveBeenCalledTimes(2)
  })

  it('stops cycles in matched RequestGroup flows', () => {
    const root: fhir4.PlanDefinition = {
      resourceType: 'PlanDefinition',
      status: 'active',
      url: 'http://example.org/root',
      action: [
        { title: 'Loop', definitionCanonical: 'http://example.org/root' },
      ],
    }
    const requestGroup: fhir4.RequestGroup = {
      resourceType: 'RequestGroup',
      id: 'group',
      status: 'active',
      intent: 'plan',
      instantiatesCanonical: ['http://example.org/root'],
      action: [
        { title: 'Loop', resource: { reference: 'RequestGroup/group' } },
      ],
    }
    const bundle: fhir4.Bundle = {
      resourceType: 'Bundle',
      type: 'collection',
      entry: [{ resource: requestGroup }],
    }
    const resolver = new BrowserResolver().addResourcesFromBundle({
      resourceType: 'Bundle',
      type: 'collection',
      entry: [{ resource: root }],
    })

    const flow = new Flow(root, resolver).generateRequestGroupFlow(bundle, root)

    expect(flow.nodes).toHaveLength(2)
    expect(flow.nodes?.[1].data.label).toContain('circular reference')
    expect(warning).toHaveBeenCalledTimes(1)
  })

  it('allows the same plan in distinct, finite RequestGroups', () => {
    const root: fhir4.PlanDefinition = {
      resourceType: 'PlanDefinition',
      status: 'active',
      url: 'http://example.org/root',
      action: [
        { title: 'Loop', definitionCanonical: 'http://example.org/root' },
      ],
    }
    const requestGroup: fhir4.RequestGroup = {
      resourceType: 'RequestGroup',
      id: 'group',
      status: 'active',
      intent: 'plan',
      instantiatesCanonical: ['http://example.org/root'],
      action: [
        { title: 'Loop', resource: { reference: 'RequestGroup/child' } },
      ],
    }
    const child: fhir4.RequestGroup = {
      resourceType: 'RequestGroup',
      id: 'child',
      status: 'active',
      intent: 'plan',
      action: [{ title: 'Loop' }],
    }
    const bundle: fhir4.Bundle = {
      resourceType: 'Bundle',
      type: 'collection',
      entry: [{ resource: requestGroup }, { resource: child }],
    }
    const resolver = new BrowserResolver().addResourcesFromBundle({
      resourceType: 'Bundle',
      type: 'collection',
      entry: [{ resource: root }],
    })

    const flow = new Flow(root, resolver).generateRequestGroupFlow(bundle, root)

    expect(flow.nodes).toHaveLength(3)
    expect(
      flow.nodes?.filter((node) => node.data.label === 'Loop')
    ).toHaveLength(2)
    expect(warning).not.toHaveBeenCalled()
  })

  it('stops cycles when displaying unmatched RequestGroup actions', () => {
    const root: fhir4.PlanDefinition = {
      resourceType: 'PlanDefinition',
      status: 'active',
      url: 'http://example.org/root',
    }
    const requestGroup: fhir4.RequestGroup = {
      resourceType: 'RequestGroup',
      id: 'group',
      status: 'active',
      intent: 'plan',
      instantiatesCanonical: ['http://example.org/root'],
      action: [
        { title: 'Loop', resource: { reference: 'RequestGroup/group' } },
      ],
    }
    const bundle: fhir4.Bundle = {
      resourceType: 'Bundle',
      type: 'collection',
      entry: [{ resource: requestGroup }],
    }

    const flow = new Flow(root, new BrowserResolver()).generateRequestGroupFlow(
      bundle,
      root
    )

    expect(flow.nodes).toHaveLength(2)
    expect(flow.nodes?.[1].data.label).toContain('circular reference')
    expect(warning).toHaveBeenCalledWith(
      'Circular reference detected while building the flow.'
    )
  })
})
