import { unstableSetRender } from 'antd'
import { createRoot } from 'react-dom/client'
import '../src/app/utils/antdReactCompatibility'

jest.mock('antd', () => ({ unstableSetRender: jest.fn() }))
jest.mock('react-dom/client', () => ({ createRoot: jest.fn() }))

it('reuses and asynchronously unmounts the Ant Design render root', async () => {
  jest.useFakeTimers()
  try {
    const render = jest.fn()
    const unmount = jest.fn()
    jest.mocked(createRoot).mockReturnValue({ render, unmount })
    const renderAntd = jest.mocked(unstableSetRender).mock.calls[0][0]
    if (!renderAntd) {
      throw new Error('Ant Design renderer was not registered')
    }

    const container = document.createElement('div')
    const first = <span>First</span>
    const second = <span>Second</span>
    renderAntd(first, container)
    const cleanup = renderAntd(second, container)

    expect(createRoot).toHaveBeenCalledTimes(1)
    expect(render).toHaveBeenNthCalledWith(1, first)
    expect(render).toHaveBeenNthCalledWith(2, second)
    const finished = cleanup()
    expect(unmount).not.toHaveBeenCalled()
    jest.runAllTimers()
    await finished
    expect(unmount).toHaveBeenCalledTimes(1)

    renderAntd(first, container)
    expect(createRoot).toHaveBeenCalledTimes(2)
  } finally {
    jest.useRealTimers()
  }
})
