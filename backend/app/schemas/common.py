from pydantic import BaseModel, ConfigDict


class Out(BaseModel):
    model_config = ConfigDict(from_attributes=True)


class Page[T](BaseModel):
    items: list[T]
    total: int
    page: int
    page_size: int

    @property
    def pages(self) -> int:
        return -(-self.total // self.page_size)


class Message(BaseModel):
    message: str


class TextPart(BaseModel):
    """A run of text; match marks search terms to highlight."""

    text: str
    match: bool = False
