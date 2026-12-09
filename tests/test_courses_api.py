async def test_create_and_list_courses(client):
    resp = await client.post("/courses", json={"name": "BDM 2026/27"})
    assert resp.status_code == 201
    body = resp.json()
    assert body["name"] == "BDM 2026/27"
    assert body["slug"] == "bdm_2026_27"

    resp = await client.get("/courses")
    assert resp.status_code == 200
    assert len(resp.json()) == 1


async def test_create_course_explicit_slug(client):
    resp = await client.post("/courses", json={"name": "BDM 2026/27", "slug": "bdm-26-27"})
    assert resp.status_code == 201
    assert resp.json()["slug"] == "bdm-26-27"


async def test_create_course_duplicate_slug_conflicts(client):
    await client.post("/courses", json={"name": "BDM 2026/27"})
    resp = await client.post("/courses", json={"name": "BDM again", "slug": "bdm_2026_27"})
    assert resp.status_code == 409


async def test_get_course_not_found(client):
    resp = await client.get("/courses/999999999")
    assert resp.status_code == 404


async def test_get_course_by_id(client):
    created = (await client.post("/courses", json={"name": "BDM 2026/27"})).json()
    resp = await client.get(f"/courses/{created['id']}")
    assert resp.status_code == 200
    assert resp.json()["name"] == "BDM 2026/27"


async def test_update_course(client):
    created = (await client.post("/courses", json={"name": "BDM"})).json()
    resp = await client.put(f"/courses/{created['id']}", json={"name": "Big Data Management"})
    assert resp.status_code == 200
    assert resp.json()["name"] == "Big Data Management"
    assert resp.json()["slug"] == "big_data_management"


async def test_update_course_keeps_own_slug(client):
    created = (await client.post("/courses", json={"name": "BDM"})).json()
    resp = await client.put(f"/courses/{created['id']}", json={"name": "BDM (renamed)", "slug": created["slug"]})
    assert resp.status_code == 200
    assert resp.json()["slug"] == created["slug"]


async def test_update_course_slug_conflict(client):
    await client.post("/courses", json={"name": "BDM"})
    other = (await client.post("/courses", json={"name": "ML"})).json()
    resp = await client.put(f"/courses/{other['id']}", json={"name": "ML", "slug": "bdm"})
    assert resp.status_code == 409


async def test_update_course_not_found(client):
    resp = await client.put("/courses/999999999", json={"name": "X"})
    assert resp.status_code == 404


async def test_delete_course(client):
    created = (await client.post("/courses", json={"name": "BDM"})).json()
    assert (await client.delete(f"/courses/{created['id']}")).status_code == 204
    assert (await client.get(f"/courses/{created['id']}")).status_code == 404


async def test_delete_course_blocked_by_rubrics(client):
    from .factories import make_course, make_rubric

    course = await make_course(client.db, "bdm")
    await make_rubric(client.db, course=course)
    resp = await client.delete(f"/courses/{course.id}")
    assert resp.status_code == 409
    assert "1 rubric(s)" in resp.json()["detail"]
