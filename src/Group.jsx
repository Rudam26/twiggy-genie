import React, { useEffect, useState } from 'react'
import { Copy, Plus } from 'lucide-react'
import { Modal } from './Profile.jsx'

export function Group({ code, api, close, editProfile }) {
  const [link, setLink] = useState('')
  const [menu, setMenu] = useState(null)
  const [busy, setBusy] = useState(false)
  const [hint, setHint] = useState('')
  async function act(fn) {
    setHint('')
    setBusy(true)
    try {
      await fn()
    } catch (e) {
      setHint(e.message)
    } finally {
      setBusy(false)
    }
  }
  const load = async () => setMenu(await api('group/join', { code, details: true }))
  useEffect(() => {
    if (code) act(load)
  }, [code])
  return (
    <Modal title={code ? 'Join group order' : 'Group order'} close={close}>
      {code ? (
        <>
          {menu && (
            <>
              <h3>
                {menu.name} · {menu.city}
              </h3>
              <p>Each tap adds one portion to the host’s cart. The host confirms the order.</p>
              <button className="link" onClick={editProfile}>
                Check your diet and allergies
              </button>
              {menu.mine?.length > 0 && (
                <section className="shares">
                  <strong>
                    Your share · ₹{menu.mine.reduce((s, d) => s + d.qty * d.price, 0)}
                  </strong>
                  {menu.mine.map((d) => (
                    <div className="row between" key={d.id}>
                      <small>
                        {d.qty} × {d.name}
                      </small>
                      <button
                        className="link"
                        disabled={busy}
                        onClick={() =>
                          act(async () => {
                            await api('group/join', { code, dish_id: d.id, remove: true })
                            await load()
                            setHint('Removed one portion of ' + d.name + '.')
                          })
                        }
                      >
                        Remove one
                      </button>
                    </div>
                  ))}
                </section>
              )}
              {!menu.dishes.length && <p>No matching dishes left within the group budget.</p>}
              {menu.dishes.map((d) => (
                <div className="choice row" key={d.id}>
                  <div>
                    <strong>{d.name}</strong>
                    <small>
                      {d.veg_type} · {d.allergens.join(', ') || 'No allergens listed'}
                    </small>
                  </div>
                  <b>₹{d.price}</b>
                  <button
                    className="icon"
                    aria-label={'Add ' + d.name}
                    disabled={busy}
                    onClick={() =>
                      act(async () => {
                        await api('group/join', { code, dish_id: d.id })
                        await load()
                        setHint('Added ' + d.name + ' to the group.')
                      })
                    }
                  >
                    <Plus size={17} />
                  </button>
                </div>
              ))}
            </>
          )}
        </>
      ) : (
        <>
          <p>
            Signed-in friends with the link can add dishes for 30 minutes. Your address stays
            private. Only you can place the order.
          </p>
          {link ? (
            <>
              <label>
                Invite link
                <input readOnly value={link} onFocus={(e) => e.target.select()} />
              </label>
              <button
                className="primary"
                disabled={busy}
                onClick={() =>
                  act(async () => {
                    await navigator.clipboard.writeText(link)
                    setHint('Link copied.')
                  })
                }
              >
                <Copy size={17} /> Copy link
              </button>
            </>
          ) : (
            <button
              className="primary"
              disabled={busy}
              onClick={() =>
                act(async () =>
                  setLink(location.origin + '/#group=' + (await api('group/invite', {})).code),
                )
              }
            >
              Create a new link
            </button>
          )}
          <button
            className="text-link"
            disabled={busy}
            onClick={() =>
              act(async () => {
                await api('group/close', {})
                close()
              })
            }
          >
            Stop sharing
          </button>
        </>
      )}
      {hint && <p role="status">{hint}</p>}
    </Modal>
  )
}
